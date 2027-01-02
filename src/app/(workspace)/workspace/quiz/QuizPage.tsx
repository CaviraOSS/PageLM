'use client';

import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope, type SourceScope } from '../../_components/useSourceScope';
import { Icon } from '../../_components/Icon';
import { EmptyState, LoadingState } from '../../_components/PracticeState';
import { AiButton } from '@/components/pagelm/ai-button';
import { Meter, Notice, PageFrame, PageHeader, Panel, StatChip, Toolbar } from '@/components/pagelm/page-kit';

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
    <button
      type="button"
      className={`pl-btn${primary ? ' pl-btn--solid' : ''}`}
      data-action={action}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={15} />
      <span>{label}</span>
    </button>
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
    <PageFrame accent="emerald" className="qz-page">
      <button type="button" className="pl-back" data-route="practice" onClick={model.back}>
        <Icon name="left" size={14} /> Studio
      </button>
      <PageHeader
        kicker="Study tools"
        title={model.finished ? 'Session complete' : 'Practice quiz'}
        lede={item ? model.topic : 'Check your understanding'}
      />

      <Panel>
        <SourcePicker compact {...picker} disabled={model.busy} />
        <form
          id="liveQuizForm"
          className="qz-form"
          onSubmit={event => {
            event.preventDefault();
            model.generate(scope);
          }}
        >
          <input
            name="topic"
            aria-label="Quiz topic"
            placeholder="What would you like to practise?"
            maxLength={4000}
            value={model.topic}
            required
            disabled={model.busy}
            onChange={event => model.setTopic(event.target.value)}
          />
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
      </Panel>

      {!item ? (
        model.busy ? (
          <LoadingState label="Creating questions…" rows={5} />
        ) : (
          <EmptyState
            icon="quiz"
            title="No quiz yet"
            description="Name a topic above. You get multiple-choice questions with a hint and an explanation for each."
          />
        )
      ) : model.finished ? (
        <>
          <Panel>
            <div className="qz-result">
              <div className="qz-ring" style={{ ['--score' as string]: pct }} role="img" aria-label={pct + '% correct'}>
                <span aria-hidden="true">{pct}%</span>
              </div>
              <div className="qz-result__copy">
                <b className="am-tabular">{score}<span>/{model.items.length}</span></b>
                <p>Correct answers</p>
              </div>
              <button className="pl-btn" type="button" data-quiz-again="" onClick={model.again}>
                <Icon name="quiz" size={15} />
                <span>Try again</span>
              </button>
            </div>
          </Panel>

          <Panel title="Review" note={`${model.items.length} question${model.items.length === 1 ? '' : 's'}`}>
            <ul className="pl-list qz-review">
              {model.items.map((question, index) => (
                <li key={index} className="qz-review__row">
                  <span className={`qz-mark${right(index) ? ' is-right' : ' is-wrong'}`} aria-hidden="true">
                    <Icon name={right(index) ? 'check' : 'close'} size={14} />
                  </span>
                  <div className="qz-review__copy">
                    <h3>{question.question}</h3>
                    <p className="qz-answer">
                      {!right(index) && (
                        <>
                          You chose: {model.checkedItems[index] ? question.options[model.answers[index]] : 'No answer'}
                          <br />
                        </>
                      )}
                      Answer: {question.options[question.correct - 1]}
                    </p>
                    <p>{question.explanation}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </>
      ) : (
        <>
          <Panel>
            <Toolbar className="pl-row--between">
              <StatChip label="question" value={`${model.index + 1} / ${model.items.length}`} accent="emerald" />
              <StatChip label="checked" value={checkedCount} accent="emerald" />
            </Toolbar>
            <Meter
              value={checkedCount}
              max={model.items.length}
              accent="emerald"
              label="Questions checked"
            />
          </Panel>

          <Panel>
            <h2 className="qz-question">{item.question}</h2>
            <div className={'qz-options ' + model.moved}>
              {item.options.map((option, index) => {
                const mark = !model.checked
                  ? ''
                  : index === item.correct - 1
                    ? 'correct'
                    : model.answers[model.index] === index
                      ? 'wrong'
                      : '';
                return (
                  <button
                    type="button"
                    key={index}
                    className={`qz-option${model.answers[model.index] === index ? ' is-selected' : ''}${mark ? ` is-${mark}` : ''}`}
                    data-pick={index}
                    aria-pressed={model.answers[model.index] === index}
                    disabled={model.checked}
                    onClick={() => model.pick(index)}
                  >
                    <span className="qz-letter">
                      {mark ? <Icon name={mark === 'correct' ? 'check' : 'close'} size={14} /> : String.fromCharCode(65 + index)}
                    </span>
                    <span className="qz-option__text">{option}</span>
                    {mark && (
                      <span className="sr-only">{mark === 'correct' ? 'Correct answer' : 'Your answer, incorrect'}</span>
                    )}
                  </button>
                );
              })}
            </div>

            {model.checked ? (
              <Notice tone={right(model.index) ? 'success' : 'error'}>
                <b>{right(model.index) ? 'Correct' : 'Not quite'}</b> {item.explanation}
              </Notice>
            ) : model.hint ? (
              <Notice tone="info">
                <b>Hint</b> {item.hint}
              </Notice>
            ) : null}

            <Toolbar className="pl-row--between">
              <Action label="Previous" icon="left" action="quiz-prev" disabled={model.index === 0} onClick={() => model.action('quiz-prev')} />
              <div className="pl-row">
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
            </Toolbar>
          </Panel>
        </>
      )}

      <style>{`
        .qz-form { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        .qz-form input { flex: 1 1 260px; }
        .qz-result { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
        .qz-ring { --score: 0; display: grid; place-items: center; width: 68px; height: 68px; border-radius: 50%; border: 2px solid #252525; background: conic-gradient(var(--pl-accent) calc(var(--score) * 1%), #161616 0); }
        .qz-ring span { display: grid; place-items: center; width: 54px; height: 54px; border-radius: 50%; background: #050506; color: var(--pl-accent); font-size: 13px; font-weight: 650; }
        .qz-result__copy { flex: 1; min-width: 120px; }
        .qz-result__copy b { display: block; font-size: 30px; line-height: 1; letter-spacing: -0.03em; color: var(--pl-accent); }
        .qz-result__copy b span { font-size: 15px; color: #858585; font-weight: 500; }
        .qz-result__copy p { margin: 4px 0 0; font-size: 12px; color: #858585; }
        .qz-review__row { display: flex; gap: 12px; align-items: flex-start; }
        .qz-mark { display: grid; place-items: center; width: 24px; height: 24px; flex: none; border-radius: 7px; border: 1px solid #252525; }
        .qz-mark.is-right { color: #34d399; border-color: #24382c; background: #06120c; }
        .qz-mark.is-wrong { color: #fb7185; border-color: #3a2327; background: #120708; }
        .qz-review__copy { display: grid; gap: 4px; min-width: 0; }
        .qz-review__copy h3 { font-size: 13.5px; font-weight: 600; }
        .qz-review__copy p { margin: 0; font-size: 12.5px; line-height: 1.55; color: #b5b5b5; }
        .qz-answer { color: #e4e4e8 !important; }
        .qz-question { margin: 0; font-size: clamp(1.2rem, 2.4vw, 1.45rem); line-height: 1.25; letter-spacing: -0.02em; font-weight: 620; color: #f5f5f5; }
        .qz-options { display: grid; gap: 8px; }
        .qz-option { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 52px; padding: 10px 14px; border: 1px solid #252525; border-radius: 10px; background: transparent; color: #e4e4e8; font: inherit; font-size: 13.5px; text-align: left; cursor: pointer; transition: border-color 160ms ease, background 160ms ease; }
        .qz-option:hover:not(:disabled) { border-color: color-mix(in srgb, var(--pl-accent) 45%, #252525); background: #060606; }
        .qz-option:disabled { cursor: default; }
        .qz-option.is-selected { border-color: color-mix(in srgb, var(--pl-accent) 70%, #252525); background: color-mix(in srgb, var(--pl-accent) 9%, transparent); }
        .qz-option.is-correct { border-color: #2c4a38; background: #06120c; color: #d5f2e3; }
        .qz-option.is-wrong { border-color: #4a2a2a; background: #120708; color: #f2d5d5; }
        .qz-letter { display: grid; place-items: center; width: 26px; height: 26px; flex: none; border-radius: 8px; border: 1px solid #252525; background: #050506; font-size: 11.5px; font-weight: 650; color: #b5b5b5; }
        .qz-option.is-selected .qz-letter { border-color: transparent; background: var(--pl-accent); color: #060606; }
        .qz-option.is-correct .qz-letter { border-color: transparent; background: #34d399; color: #04140c; }
        .qz-option.is-wrong .qz-letter { border-color: transparent; background: #fb7185; color: #16060a; }
        .qz-option__text { min-width: 0; overflow-wrap: anywhere; }
      `}</style>
    </PageFrame>
  );
}
