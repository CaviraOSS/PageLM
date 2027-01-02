'use client';

import { useMemo, useState } from 'react';
import { Button } from '../../../app/(workspace)/_components/ui-kit/components/motion/button/base';
import { StatefulButton } from '../../../app/(workspace)/_components/ui-kit/components/motion/button/stateful';
import { Card } from '../../../app/(workspace)/_components/ui-kit/components/motion/card';
import { NumberTicker } from '../../../app/(workspace)/_components/ui-kit/components/motion/number-ticker';
import { RadioGroup, RadioGroupItem } from '../../../app/(workspace)/_components/ui-kit/components/motion/radio';
import { DonutChart } from '../../../app/(workspace)/workspace/_studio/donut-chart';
import type { QuizWidgetData } from '../../../modules/ai/chat-widget-schema.ts';
import { WidgetShell } from './WidgetChrome';

type CheckState = 'idle' | 'success' | 'error';

export function QuizWidget({ title, data }: { title: string; data: QuizWidgetData }) {
  const total = data.questions.length;
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [finished, setFinished] = useState(false);

  const question = data.questions[index];
  const currentSelection = selected[index] ?? '';
  const isChecked = checked[index] === true;
  const isCorrect = isChecked && Number(currentSelection) === question.correctIndex;
  const answeredCount = Object.keys(checked).length;
  const correctCount = data.questions.reduce((sum, item, i) => sum + (checked[i] && Number(selected[i]) === item.correctIndex ? 1 : 0), 0);
  const progressPct = Math.round((answeredCount / total) * 100);
  const scorePct = answeredCount ? Math.round((correctCount / answeredCount) * 100) : 0;
  const passPercent = data.passPercent ?? 60;
  const passed = scorePct >= passPercent;

  const checkState: CheckState = !isChecked ? 'idle' : isCorrect ? 'success' : 'error';

  function choose(value: string) {
    if (checked[index]) return;
    setSelected((prev) => ({ ...prev, [index]: value }));
  }

  function checkAnswer() {
    if (!currentSelection || checked[index]) return;
    setChecked((prev) => ({ ...prev, [index]: true }));
  }

  function nextQuestion() {
    if (index + 1 >= total) {
      setFinished(true);
      return;
    }
    setIndex((i) => i + 1);
  }

  function reset() {
    setIndex(0);
    setSelected({});
    setChecked({});
    setFinished(false);
  }

  const donutSegments = useMemo(() => [
    { id: 'correct', name: 'Correct', color: '#f5f5f5', value: correctCount },
    { id: 'incorrect', name: 'To review', color: '#6b6b6b', value: Math.max(0, answeredCount - correctCount) },
    { id: 'remaining', name: 'Remaining', color: '#1c1c1c', value: Math.max(0, total - answeredCount) },
  ], [answeredCount, correctCount, total]);

  return (
    <WidgetShell
      kicker="Interactive quiz"
      title={title}
      subtitle={data.subtitle}
      actions={
        <Button type="button" size="sm" variant="ghost" className="cw-btn" onClick={reset}>
          Restart
        </Button>
      }
    >
      {finished ? (
        <div className="cw-quiz-result">
          <Card className="cw-card cw-result-card" variant="outlined">
            <DonutChart
              segments={[
                { id: 'correct', name: 'Correct', color: '#f5f5f5', value: correctCount },
                { id: 'missed', name: 'Missed', color: '#2c2c2c', value: Math.max(0, total - correctCount) },
              ]}
              label="Quiz score"
              centerValue={scorePct}
              formatValue={(value) => `${Math.round(value)}%`}
              size={168}
            />
            <div className="cw-result-copy">
              <span className="cw-label">{passed ? 'Passed' : 'Keep practising'}</span>
              <div className="cw-result-score">
                <NumberTicker value={correctCount} decimals={0} startOnView={false} />
                <span className="cw-unit">/ {total}</span>
              </div>
              <p className="cw-muted">
                {scorePct}% accuracy · pass mark {passPercent}%
              </p>
              <StatefulButton type="button" size="sm" state="idle" className="cw-btn" successText="Restarted" onClick={reset}>
                Try again
              </StatefulButton>
            </div>
          </Card>
        </div>
      ) : (
        <div className="cw-quiz-layout">
          <div className="cw-quiz-main">
            <Card className="cw-card cw-question-card" variant="outlined">
              <div className="cw-question-head">
                <span className="cw-chip">Question {index + 1} of {total}</span>
                <span className="cw-muted">{progressPct}% answered</span>
              </div>
              <h5 className="cw-question-prompt">{question.prompt}</h5>
              <RadioGroup
                value={currentSelection}
                onValueChange={choose}
                aria-label={`Question ${index + 1} options`}
                className="cw-radio-list"
              >
                {question.options.map((option, optionIndex) => {
                  const selectedOption = currentSelection === String(optionIndex);
                  const revealCorrect = isChecked && optionIndex === question.correctIndex;
                  const revealWrong = isChecked && selectedOption && optionIndex !== question.correctIndex;
                  return (
                    <Card
                      key={`${index}-${optionIndex}`}
                      variant="outlined"
                      interactive
                      selected={selectedOption}
                      className={`cw-radio-card${revealCorrect ? ' is-correct' : ''}${revealWrong ? ' is-wrong' : ''}`}
                    >
                      <RadioGroupItem
                        value={String(optionIndex)}
                        label={option}
                        disabled={isChecked}
                        className="cw-radio-item"
                      />
                    </Card>
                  );
                })}
              </RadioGroup>

              {isChecked && question.explanation ? (
                <div className={`cw-explanation${isCorrect ? ' is-correct' : ' is-wrong'}`} role="status">
                  <span className="cw-label">{isCorrect ? 'Correct' : `Not quite — answer: ${question.options[question.correctIndex]}`}</span>
                  <p>{question.explanation}</p>
                </div>
              ) : null}

              <div className="cw-question-actions">
                <StatefulButton
                  type="button"
                  size="sm"
                  className="cw-btn cw-btn-primary"
                  state={checkState}
                  disabled={!currentSelection || isChecked}
                  loadingText="Checking…"
                  successText="Correct"
                  errorText="Review it"
                  onClick={checkAnswer}
                >
                  Check answer
                </StatefulButton>
                {isChecked ? (
                  <Button type="button" size="sm" variant="outline" className="cw-btn" onClick={nextQuestion}>
                    {index + 1 >= total ? 'See results' : 'Next question'}
                  </Button>
                ) : null}
              </div>
            </Card>
          </div>

          <Card className="cw-card cw-quiz-side" variant="outlined">
            <DonutChart
              segments={donutSegments}
              label="Quiz progress"
              centerValue={progressPct}
              formatValue={(value) => `${Math.round(value)}%`}
              size={148}
              legend={false}
            />
            <dl className="cw-stat-list">
              <div><dt>Answered</dt><dd>{answeredCount}/{total}</dd></div>
              <div><dt>Correct</dt><dd>{correctCount}</dd></div>
              <div><dt>Accuracy</dt><dd>{answeredCount ? `${scorePct}%` : '—'}</dd></div>
            </dl>
            <div className="cw-dots" role="list" aria-label="Question progress">
              {data.questions.map((item, i) => {
                const state = checked[i] ? (Number(selected[i]) === item.correctIndex ? 'correct' : 'wrong') : i === index ? 'current' : 'open';
                return (
                  <button
                    key={i}
                    type="button"
                    role="listitem"
                    aria-label={`Question ${i + 1}: ${state}`}
                    className={`cw-dot is-${state}`}
                    onClick={() => setIndex(i)}
                  />
                );
              })}
            </div>
          </Card>
        </div>
      )}
    </WidgetShell>
  );
}
