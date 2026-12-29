'use client';

import ToolPage from '../../_components/ToolPage';

type Turn = {
  question: string;
  result: { answer: string; flashcards: { q: string; a: string }[] };
  saved: number[];
};

export type CompanionModel = {
  source: string;
  mode: string;
  file: string;
  question: string;
  busy: boolean;
  error: string;
  sourcesError: string;
  sources: { task_id: string; id: string; task: string; name: string }[];
  turns: Turn[];
  back: () => void;
  change: (field: string, value: string) => void;
  submit: () => void;
  saveCard: (i: number, j: number) => void;
};

export default function CompanionPage({ model }: { model: CompanionModel }) {
  return (
    <ToolPage
      back={model.back}
      title="Study companion"
      description="Ask questions grounded in your study material"
    >
      <div className="lesson companion-intro texture-surface">
        <div>
          <h2>Study alongside your material</h2>
          <p>Answers may still contain mistakes.</p>
        </div>
      </div>

      <form
        id="liveCompanionForm"
        className="live-card-form"
        onSubmit={event => {
          event.preventDefault();
          event.stopPropagation();
          event.nativeEvent.stopImmediatePropagation();
          model.submit();
        }}
      >
        <label>
          Study material
          <select
            name="mode"
            value={model.mode}
            disabled={model.busy}
            onChange={event => {
              event.stopPropagation();
              event.nativeEvent.stopImmediatePropagation();
              model.change('mode', event.target.value);
            }}
          >
            <option value="text">Pasted text</option>
            <option value="file">Planner attachment</option>
          </select>
        </label>

        {model.mode === 'text' ? (
          <label>
            Material
            <textarea
              id="companionText"
              name="source"
              className="editor"
              maxLength={50000}
              placeholder="Paste your notes or an excerpt…"
              disabled={model.busy}
              value={model.source}
              onChange={event => {
                event.stopPropagation();
                event.nativeEvent.stopImmediatePropagation();
                model.change('source', event.target.value);
              }}
            />
          </label>
        ) : (
          <>
            <label>
              Planner attachment
              <select
                name="file"
                disabled={model.busy}
                value={model.file}
                onChange={event => {
                  event.stopPropagation();
                  event.nativeEvent.stopImmediatePropagation();
                  model.change('file', event.target.value);
                }}
              >
                <option value="">Choose a file</option>
                {model.sources.map(source => (
                  <option
                    key={source.task_id + ':' + source.id}
                    value={
                      '/tasks/' + source.task_id + '/files/' + source.id
                    }
                  >
                    {source.task} · {source.name}
                  </option>
                ))}
              </select>
            </label>
            {!model.sources.length && (
              <small>
                {model.sourcesError || 'Add a source to a planner task first.'}
              </small>
            )}
          </>
        )}

        <label>
          Question
          <textarea
            name="question"
            className="editor"
            maxLength={10000}
            placeholder="Ask about your material…"
            disabled={model.busy}
            value={model.question}
            onChange={event => {
              event.stopPropagation();
              event.nativeEvent.stopImmediatePropagation();
              model.change('question', event.target.value);
            }}
          />
        </label>

        <button className="action primary" type="submit" disabled={model.busy}>
          {model.busy ? 'Working…' : 'Ask companion'}
        </button>
      </form>

      {model.error && <p role="alert">{model.error}</p>}

      {model.turns.length ? (
        model.turns.map((turn, turnIndex) => (
          <article className="lesson" key={turnIndex}>
            <h3>{turn.question}</h3>
            <p>{turn.result.answer}</p>
            {turn.result.flashcards.length > 0 && (
              <>
                <h3>Suggested flashcards</h3>
                {turn.result.flashcards.map((card, cardIndex) => (
                  <div key={cardIndex} className="notice">
                    <p>
                      <strong>{card.q}</strong>
                      <br />
                      {card.a}
                      <br />
                      <button
                        type="button"
                        className="action secondary"
                        disabled={
                          model.busy || turn.saved.includes(cardIndex)
                        }
                        onClick={event => {
                          event.stopPropagation();
                          event.nativeEvent.stopImmediatePropagation();
                          model.saveCard(turnIndex, cardIndex);
                        }}
                      >
                        {turn.saved.includes(cardIndex)
                          ? 'Saved'
                          : 'Save card'}
                      </button>
                    </p>
                  </div>
                ))}
              </>
            )}
          </article>
        ))
      ) : (
        <p>Choose material and ask your first question.</p>
      )}
    </ToolPage>
  );
}
