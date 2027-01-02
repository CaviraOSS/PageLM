'use client';

import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope, type SourceScope } from '../../_components/useSourceScope';
import { Icon } from '../../_components/Icon';
import { LoadingState } from '../../_components/PracticeState';
import { AiButton } from '@/components/pagelm/ai-button';
import { Notice } from '@/components/pagelm/page-kit';
import { Button } from '../../_components/ui-kit/components/motion/button/base';
import { RadioGroup, RadioGroupItem } from '../../_components/ui-kit/components/motion/radio';
import { BouncyAccordion } from '../../_components/ui-kit/components/motion/bouncy-accordion';
import { StudyEmpty, StudyProgress, StudyTool } from '../_study-tool/StudyTool';
import './quiz.css';

type Question = {
  question: string;
  options: string[];
  correct: number;
  hint: string;
  explanation: string;
};

export type QuizModel = {
  topic: string;
  busy: boolean;
  error: string;
  items: Question[];
  index: number;
  answers: Record<number, number>;
  checked: boolean;
  checkedItems: Record<number, boolean>;
  finished: boolean;
  hint: boolean;
  moved: string;
  back: () => void;
  setTopic: (topic: string) => void;
  generate: (scope?: SourceScope) => void;
  pick: (option: number) => void;
  action: (action: string) => void;
  again: () => void;
};

function Action({
  label,
  icon,
  action,
  primary = false,
  disabled = false,
  onClick,
}: {
  label: string;
  icon: string;
  action: string;
  primary?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      className="study-button"
      data-primary={primary || undefined}
      data-action={action}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={15} />
      <span>{label}</span>
    </Button>
  );
}

export default function QuizPage({ model }: { model: QuizModel }) {
  const { scope, picker } = useSourceScope();
  const item = model.items[model.index];

  // Backend stores the correct option as 1-based; zero-based indexes are ours.
  // Don't "fix" that mismatch by guessing — it will mark every answer wrong.
  const right = (index: number) =>
    !!model.checkedItems[index] &&
    model.answers[index] === model.items[index].correct - 1;

  const score = model.items.filter((_, index) => right(index)).length;
  const pct = model.items.length
    ? Math.round((score / model.items.length) * 100)
    : 0;
  const checkedCount = Object.keys(model.checkedItems).length;

  return (
    <StudyTool title="Practice quiz" back={model.back} className="qz-page">
      <div className="qz-workspace">
      <aside className="qz-setup" aria-labelledby="quiz-setup">
        <h2 id="quiz-setup">{item ? 'New practice' : 'Set up a quiz'}</h2>
        <p>Choose what to practice. Add sources to ground the questions in your material.</p>
        <form
          id="liveQuizForm"
          className="qz-form"
          onSubmit={event => {
            event.preventDefault();
            model.generate(scope);
          }}
        >
          <input
            className="study-field"
            name="topic"
            aria-label="Quiz topic"
            placeholder="What would you like to practise?"
            maxLength={4000}
            value={model.topic}
            required
            disabled={model.busy}
            onChange={event => model.setTopic(event.target.value)}
          />
          <SourcePicker compact {...picker} disabled={model.busy} />
          <AiButton
            variant="solid"
            loadingLabel={['Drafting questions', 'Checking answers']}
            doneLabel="Quiz ready"
            disabled={model.busy || !model.topic.trim()}
            onClick={() => model.generate(scope)}
          >
            Generate quiz
          </AiButton>
        </form>
        {model.error ? <Notice tone="error">{model.error}</Notice> : null}
      </aside>

      <section className="qz-work" aria-label="Quiz worksheet">
      {!item ? (
        model.busy ? (
          <LoadingState label="Creating questions…" rows={5} />
        ) : (
          <StudyEmpty icon="quiz" title="No quiz yet">Your questions will appear here. Each one has a hint and an explanation.</StudyEmpty>
        )
      ) : model.finished ? (
        <>
          <header className="qz-result">
            <div><p>{model.topic}</p><h2>Session complete</h2><p>{score} of {model.items.length} correct · {pct}%</p></div>
            <Button className="study-button" type="button" data-quiz-again="" onClick={model.again}>Try again</Button>
          </header>
          <h3 className="qz-review-title">Review your answers</h3>
          <BouncyAccordion items={model.items.map((question, index) => ({
            id: String(index),
            title: `${index + 1}. ${question.question}`,
            icon: <Icon name={right(index) ? 'check' : 'close'} size={16} />,
            description: <div className="qz-explanation">
              {!right(index) && <p>Your answer: {model.checkedItems[index] ? question.options[model.answers[index]] : 'No answer'}</p>}
              <p><strong>Answer:</strong> {question.options[question.correct - 1]}</p>
              <p>{question.explanation}</p>
            </div>,
          }))} />
        </>
      ) : (
        <>
          <header className="qz-progress">
            <div><span>Question {model.index + 1} of {model.items.length}</span><span>{checkedCount} checked</span></div>
            <StudyProgress count={checkedCount} label="Questions checked" states={model.items.map((_, i) => i === model.index && !model.checkedItems[i] ? 'active' : model.checkedItems[i] ? 'done' : 'waiting')} />
          </header>
          <h2 id="quiz-prompt" className="qz-question">{item.question}</h2>
            <RadioGroup aria-labelledby="quiz-prompt" className={'qz-options ' + model.moved} value={model.answers[model.index]?.toString() ?? ''} onValueChange={value => model.pick(Number(value))}>
              {item.options.map((option, index) => {
                const mark = !model.checked
                  ? ''
                  : index === item.correct - 1
                    ? 'correct'
                    : model.answers[model.index] === index
                      ? 'wrong'
                      : '';
                return (
                  <RadioGroupItem
                    key={index}
                    className={`qz-option${model.answers[model.index] === index ? ' is-selected' : ''}${mark ? ` is-${mark}` : ''}`}
                    value={String(index)}
                    disabled={model.checked}
                    label={`${String.fromCharCode(65 + index)}. ${option}`}
                    description={mark === 'correct' ? 'Correct answer' : mark === 'wrong' ? 'Your answer, incorrect' : undefined}
                  />
                );
              })}
            </RadioGroup>

            {model.checked ? (
              <Notice tone={right(model.index) ? 'success' : 'error'}>
                <b>{right(model.index) ? 'Correct' : 'Not quite'}</b> {item.explanation}
              </Notice>
            ) : model.hint ? (
              <Notice tone="info">
                <b>Hint</b> {item.hint}
              </Notice>
            ) : null}

            <footer className="qz-actions">
              <Action label="Previous" icon="left" action="quiz-prev" disabled={model.index === 0} onClick={() => model.action('quiz-prev')} />
              <div>
                {!model.checked && (
                  <Action label={model.hint ? 'Hide hint' : 'Hint'} icon="info" action="quiz-hint" onClick={() => model.action('quiz-hint')} />
                )}
                {model.checked ? (
                  <Action
                    label={model.index === model.items.length - 1 ? 'See results' : 'Next question'}
                    icon="right"
                    action="quiz-next"
                    primary
                    onClick={() => model.action('quiz-next')}
                  />
                ) : (
                  <Action
                    label="Check answer"
                    icon="check"
                    action="quiz-check"
                    primary
                    disabled={model.answers[model.index] === undefined}
                    onClick={() => model.action('quiz-check')}
                  />
                )}
              </div>
            </footer>
        </>
      )}
      </section>
      </div>
    </StudyTool>
  );
}
