'use client';

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../_components/Icon';
import { STYLES as C } from './styles';
import type { Attempt, Exam, QuestionType, Verdict } from './types';

export type PrintMode = 'paper' | 'key';

export type PrintQuestion = {
  number: number;
  type: QuestionType;
  concept: string;
  question: string;
  points: number;
  options: string[];
  assertion?: string;
  reason?: string;
  unit?: string;
  tolerance?: number;
  answer?: string;
  correctIndex?: number;
  rubric?: string[];
  explanation?: string;
  userAnswer?: number | string | null;
  verdict?: Verdict;
};

const TYPE_LABEL: Record<QuestionType, string> = {
  mcq: 'Multiple choice',
  short: 'Short answer',
  free: 'Free response',
  numerical: 'Numerical',
  assertion: 'Assertion-reason'
};

const PRINT_CSS = `
.examlab-print-root { position: fixed; inset: 0; z-index: 90; overflow: auto; background: #050506; padding: 18px 14px 42px; }
.examlab-print-toolbar { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; width: min(860px, 100%); margin: 0 auto 14px; padding: 10px 12px; border: 1px solid #1b1b21; border-radius: 14px; background: rgba(8,8,10,0.94); backdrop-filter: blur(8px); }
.examlab-print-toolbar-title { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.examlab-print-toolbar-eyebrow { margin: 0; font-family: var(--mono); font-size: 10px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: #7ca0ff; }
.examlab-print-toolbar-heading { margin: 0; font-family: var(--font); font-size: 13px; font-weight: 600; color: #f1f1ef; }
.examlab-print-toolbar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.examlab-print-sheet { width: min(820px, 100%); margin: 0 auto; padding: 40px 44px 46px; border-radius: 14px; background: #fff; color: #17171b; box-shadow: 0 24px 80px rgba(0,0,0,0.55); font-family: ui-serif, Georgia, 'Times New Roman', serif; font-size: 13.5px; line-height: 1.6; }
.examlab-print-sheet h1 { margin: 0 0 6px; font-size: 24px; line-height: 1.25; letter-spacing: -0.01em; }
.examlab-print-sheet .examlab-print-topic { margin: 0 0 4px; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 12px; color: #55555f; }
.examlab-print-sheet .examlab-print-meta { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 11.5px; color: #6a6a74; }
.examlab-print-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding-bottom: 14px; border-bottom: 1.5px solid #17171b; }
.examlab-print-kind { font-family: ui-sans-serif, system-ui, sans-serif; font-size: 10px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; padding: 4px 8px; border: 1px solid #17171b; border-radius: 999px; white-space: nowrap; }
.examlab-print-fields { display: flex; gap: 24px; flex-wrap: wrap; margin-top: 12px; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 11.5px; color: #3c3c46; }
.examlab-print-instructions { margin: 12px 0 0; padding: 8px 10px; border: 1px solid #d9d9df; border-radius: 8px; background: #f7f7f8; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 11.5px; color: #44444e; }
.examlab-print-question { padding: 16px 0 14px; border-bottom: 1px solid #e4e4e8; break-inside: avoid; page-break-inside: avoid; }
.examlab-print-question:last-child { border-bottom: 0; }
.examlab-print-qhead { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 5px; font-family: ui-sans-serif, system-ui, sans-serif; }
.examlab-print-qnum { font-size: 12px; font-weight: 700; color: #17171b; }
.examlab-print-qmeta { font-size: 10.5px; color: #6a6a74; white-space: nowrap; }
.examlab-print-qtext { margin: 0 0 8px; font-size: 13.5px; font-weight: 600; line-height: 1.5; }
.examlab-print-block { margin: 6px 0; padding: 7px 10px; border-left: 2.5px solid #17171b; background: #f6f6f7; font-size: 12.5px; }
.examlab-print-block strong { font-family: ui-sans-serif, system-ui, sans-serif; font-size: 10.5px; letter-spacing: .04em; text-transform: uppercase; display: block; margin-bottom: 2px; color: #55555f; }
.examlab-print-options { list-style: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 18px; margin: 8px 0 0; padding: 0; font-size: 12.5px; }
.examlab-print-options li { display: flex; gap: 6px; }
.examlab-print-options strong { font-family: ui-sans-serif, system-ui, sans-serif; font-size: 11.5px; flex-shrink: 0; }
.examlab-print-lines { display: flex; flex-direction: column; gap: 18px; margin-top: 12px; }
.examlab-print-line { height: 1px; background: #cfcfd6; }
.examlab-print-numeric-line { margin-top: 12px; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 12px; color: #44444e; }
.examlab-print-numeric-line span { display: inline-block; min-width: 180px; border-bottom: 1px solid #17171b; }
.examlab-print-answer { margin: 6px 0; padding: 8px 10px; border: 1px solid #cfd8f4; border-radius: 8px; background: #f4f7ff; font-size: 12.5px; }
.examlab-print-answer strong { display: block; margin-bottom: 2px; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 10.5px; letter-spacing: .05em; text-transform: uppercase; color: #33478a; }
.examlab-print-rubric { margin: 6px 0 0; padding-left: 18px; font-size: 12px; color: #3c3c46; }
.examlab-print-explanation { margin: 6px 0 0; font-size: 12.5px; color: #3c3c46; }
.examlab-print-explanation strong { font-family: ui-sans-serif, system-ui, sans-serif; font-size: 10.5px; letter-spacing: .05em; text-transform: uppercase; color: #55555f; display: block; margin-bottom: 2px; }
.examlab-print-footer { margin-top: 18px; padding-top: 10px; border-top: 1px solid #e4e4e8; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 10.5px; color: #7a7a84; display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
@page { margin: 14mm; }
@media print {
  html, body { background: #fff !important; height: auto !important; min-height: 0 !important; overflow: visible !important; }
  body > *:not(.examlab-print-root) { display: none !important; }
  .examlab-print-root { position: static !important; inset: auto !important; z-index: auto !important; display: block !important; overflow: visible !important; background: #fff !important; padding: 0 !important; }
  .examlab-print-toolbar { display: none !important; }
  .examlab-print-sheet { width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
}
@media (max-width: 640px) {
  .examlab-print-sheet { padding: 24px 18px 30px; }
  .examlab-print-options { grid-template-columns: minmax(0, 1fr); }
}
`;

export function print_questions_from_exam(exam: Exam): PrintQuestion[] {
  return exam.questions.map((question, index) => ({
    number: index + 1,
    type: question.type,
    concept: question.concept,
    question: question.question,
    points: question.points,
    options: [...question.options],
    ...(question.assertion ? { assertion: question.assertion } : {}),
    ...(question.reason ? { reason: question.reason } : {}),
    ...(question.unit ? { unit: question.unit } : {}),
    ...(typeof question.tolerance === 'number' ? { tolerance: question.tolerance } : {})
  }));
}

export function print_questions_from_attempt(attempt: Attempt, mode: PrintMode): PrintQuestion[] {
  return attempt.items.map((item, index) => ({
    number: index + 1,
    type: item.type,
    concept: item.concept,
    question: item.question,
    points: item.points,
    options: [...item.options],
    ...(item.assertion ? { assertion: item.assertion } : {}),
    ...(item.reason ? { reason: item.reason } : {}),
    ...(item.unit ? { unit: item.unit } : {}),
    ...(typeof item.tolerance === 'number' ? { tolerance: item.tolerance } : {}),
    ...(mode === 'key'
      ? {
          answer: item.correctAnswer,
          correctIndex: item.correctIndex,
          rubric: [...item.rubric],
          explanation: item.explanation
        }
      : {})
  }));
}

function formatTimeLimit(seconds: number): string {
  if (!seconds || seconds <= 0) return 'Untimed';
  const minutes = Math.round(seconds / 60);
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours}h ${rest}m` : `${hours}h`;
  }
  return `${minutes} min`;
}

function PaperQuestion({ question }: { question: PrintQuestion }) {
  const isChoice = question.type === 'mcq' || question.type === 'assertion';
  return (
    <article className="examlab-print-question">
      <div className="examlab-print-qhead">
        <span className="examlab-print-qnum">Question {question.number}</span>
        <span className="examlab-print-qmeta">
          {TYPE_LABEL[question.type]} · {question.points} pt{question.points === 1 ? '' : 's'} · {question.concept}
        </span>
      </div>
      <p className="examlab-print-qtext">{question.question}</p>
      {question.type === 'assertion' && (
        <>
          <div className="examlab-print-block">
            <strong>Assertion (A)</strong>
            {question.assertion}
          </div>
          <div className="examlab-print-block">
            <strong>Reason (R)</strong>
            {question.reason}
          </div>
        </>
      )}
      {isChoice ? (
        <ol className="examlab-print-options">
          {question.options.map((option, optionIndex) => (
            <li key={optionIndex}>
              <strong>{String.fromCharCode(65 + optionIndex)}.</strong>
              <span>{option}</span>
            </li>
          ))}
        </ol>
      ) : question.type === 'numerical' ? (
        <p className="examlab-print-numeric-line">
          Answer: <span />
          {question.unit ? ` ${question.unit}` : ''}
          {question.tolerance !== undefined && question.tolerance > 0 ? ` (±${question.tolerance})` : ''}
        </p>
      ) : (
        <div className="examlab-print-lines">
          {Array.from({ length: question.type === 'short' ? 2 : 5 }, (_, lineIndex) => (
            <div key={lineIndex} className="examlab-print-line" />
          ))}
        </div>
      )}
    </article>
  );
}

function KeyQuestion({ question }: { question: PrintQuestion }) {
  const isChoice = question.type === 'mcq' || question.type === 'assertion';
  const correctIndex = typeof question.correctIndex === 'number' ? question.correctIndex : -1;
  const correctOption = correctIndex >= 0 && question.options[correctIndex]
    ? `${String.fromCharCode(65 + correctIndex)}. ${question.options[correctIndex]}`
    : question.answer ?? '';
  return (
    <article className="examlab-print-question">
      <div className="examlab-print-qhead">
        <span className="examlab-print-qnum">Question {question.number}</span>
        <span className="examlab-print-qmeta">
          {TYPE_LABEL[question.type]} · {question.points} pt{question.points === 1 ? '' : 's'}
        </span>
      </div>
      <p className="examlab-print-qtext">{question.question}</p>
      {question.type === 'assertion' && (
        <>
          <div className="examlab-print-block">
            <strong>Assertion (A)</strong>
            {question.assertion}
          </div>
          <div className="examlab-print-block">
            <strong>Reason (R)</strong>
            {question.reason}
          </div>
        </>
      )}
      <div className="examlab-print-answer">
        <strong>{isChoice ? 'Correct choice' : question.type === 'numerical' ? 'Answer' : 'Model answer'}</strong>
        {isChoice
          ? correctOption
          : question.type === 'numerical'
            ? `${question.answer ?? ''}${question.unit ? ` ${question.unit}` : ''}${question.tolerance !== undefined && question.tolerance > 0 ? ` (±${question.tolerance})` : ''}`
            : question.answer ?? ''}
      </div>
      {!!question.rubric?.length && (
        <ul className="examlab-print-rubric">
          {question.rubric.map(point => <li key={point}>{point}</li>)}
        </ul>
      )}
      {question.explanation && (
        <p className="examlab-print-explanation">
          <strong>Explanation</strong>
          {question.explanation}
        </p>
      )}
    </article>
  );
}

export default function PrintSheet({
  mode,
  title,
  topic,
  timeLimitSec,
  questions,
  onClose
}: {
  mode: PrintMode;
  title: string;
  topic: string;
  timeLimitSec: number;
  questions: PrintQuestion[];
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  const totalPoints = questions.reduce((sum, question) => sum + question.points, 0);
  const isKey = mode === 'key';

  return createPortal(
    <div className="examlab-print-root" role="dialog" aria-modal="true" aria-label={isKey ? 'Answer key preview' : 'Question paper preview'}>
      <style>{PRINT_CSS}</style>
      <div className="examlab-print-toolbar">
        <div className="examlab-print-toolbar-title">
          <p className="examlab-print-toolbar-eyebrow">{isKey ? 'Answer key' : 'Question paper'}</p>
          <p className="examlab-print-toolbar-heading">{isKey ? 'Answer key preview — use Print or Save as PDF' : 'Question paper preview — use Print or Save as PDF'}</p>
        </div>
        <div className="examlab-print-toolbar-actions">
          <button type="button" className={`${C.btn} ${C.btnPrimary} ${C.btnSmall}`} onClick={() => window.print()}>
            <Icon name="file" size={14} />
            Print / Save as PDF
          </button>
          <button type="button" className={`${C.btn} ${C.btnGhost} ${C.btnSmall}`} onClick={onClose}>
            <Icon name="close" size={14} />
            Close
          </button>
        </div>
      </div>
      <div className="examlab-print-sheet" data-print-sheet={mode}>
        <div className="examlab-print-header">
          <div>
            <h1>{title}</h1>
            <p className="examlab-print-topic">{topic || 'General'}</p>
            <p className="examlab-print-meta">
              {questions.length} question{questions.length === 1 ? '' : 's'} · {totalPoints} point{totalPoints === 1 ? '' : 's'} · {formatTimeLimit(timeLimitSec)}
            </p>
          </div>
          <span className="examlab-print-kind">{isKey ? 'Answer key' : 'Question paper'}</span>
        </div>
        {!isKey && (
          <>
            <div className="examlab-print-fields">
              <span>Name: ________________________________</span>
              <span>Date: ________________</span>
            </div>
            <p className="examlab-print-instructions">
              Answer all questions. Show working for numerical questions and include the unit when one is specified.
              {questions.some(question => question.type === 'short' || question.type === 'free') ? ' Open-response answers are graded against a rubric.' : ''}
            </p>
          </>
        )}
        <div>
          {questions.map(question => (
            isKey
              ? <KeyQuestion key={question.number} question={question} />
              : <PaperQuestion key={question.number} question={question} />
          ))}
        </div>
        <div className="examlab-print-footer">
          <span>Generated with PageLM ExamLab</span>
          <span>{isKey ? 'For self-checking after submission' : 'Keep this paper for working and annotations'}</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
