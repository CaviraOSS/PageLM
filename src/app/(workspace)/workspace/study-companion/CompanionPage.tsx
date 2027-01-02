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

const CSS = `
.cmp-form { display: grid; gap: 14px; padding-top: 16px; border-top: 1px solid var(--lm-line); margin: 0 0 8px; }
.cmp-form label { display: grid; gap: 6px; min-width: 0; color: var(--lm-ink-faint); font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; }
.cmp-form select, .cmp-form textarea { width: 100%; min-width: 0; border: 1px solid var(--lm-line); border-radius: 9px; background: var(--lm-panel); color: var(--lm-ink); font: inherit; font-size: 13px; line-height: 1.55; padding: 9px 11px; outline: none; transition: border-color .16s ease; }
.cmp-form textarea { min-height: 150px; resize: vertical; }
.cmp-form #companionText { min-height: 220px; font-family: var(--lm-mono, ui-monospace, monospace); font-size: 12.5px; }
.cmp-form select:focus, .cmp-form textarea:focus { border-color: var(--lm-line-strong); }
.cmp-form small { color: var(--lm-ink-faint); font-size: 11.5px; letter-spacing: 0; text-transform: none; font-weight: 400; }
.cmp-form button { justify-self: start; }
.cmp-turn { display: grid; gap: 10px; padding: 18px 0 0; margin-top: 18px; border-top: 1px solid var(--lm-line); }
.cmp-turn h3 { margin: 0; font-size: 14px; font-weight: 600; letter-spacing: -0.015em; color: var(--lm-ink); }
.cmp-turn p { margin: 0; max-width: 70ch; font-size: 14px; line-height: 1.7; color: var(--lm-ink-soft); white-space: pre-wrap; }
.cmp-card { display: grid; gap: 8px; padding: 12px 0 0; border-top: 1px solid var(--lm-line); }
.cmp-card strong { display: block; font-size: 13px; font-weight: 600; color: var(--lm-ink); }
.cmp-card span { display: block; font-size: 13px; line-height: 1.6; color: var(--lm-ink-soft); }
.cmp-card button { justify-self: start; }
.cmp-empty { margin: 0; font-size: 12.5px; color: var(--lm-ink-faint); }
`;

export default function CompanionPage({ model }: { model: CompanionModel }) {
  return (
    <ToolPage
      back={model.back}
      title="Study companion"
      description="Ask questions grounded in your study material"
    >
      <style>{CSS}</style>
      <form
        id="liveCompanionForm"
        className="cmp-form live-card-form"
        onSubmit={event => {
          event.preventDefault();
          model.submit();
        }}
      >
        <label>
          Study material
          <select
            name="mode"
            value={model.mode}
            disabled={model.busy}
            onChange={event => model.change('mode', event.target.value)}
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
              onChange={event => model.change('source', event.target.value)}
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
                onChange={event => model.change('file', event.target.value)}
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
            onChange={event => model.change('question', event.target.value)}
          />
        </label>

        <button className="action primary" type="submit" disabled={model.busy}>
          {model.busy ? 'Working…' : 'Ask companion'}
        </button>
      </form>

      {model.error && <p role="alert">{model.error}</p>}

      {model.turns.length ? (
        model.turns.map((turn, turnIndex) => (
          <article className="cmp-turn lesson" key={turnIndex}>
            <h3>{turn.question}</h3>
            <p>{turn.result.answer}</p>
            {turn.result.flashcards.length > 0 && (
              <>
                <h3>Suggested flashcards</h3>
                {turn.result.flashcards.map((card, cardIndex) => (
                  <div key={cardIndex} className="cmp-card">
                    <strong>{card.q}</strong>
                    <span>{card.a}</span>
                    <button
                      type="button"
                      className="action secondary"
                      disabled={model.busy || turn.saved.includes(cardIndex)}
                      onClick={() => model.saveCard(turnIndex, cardIndex)}
                    >
                      {turn.saved.includes(cardIndex) ? 'Saved' : 'Save card'}
                    </button>
                  </div>
                ))}
              </>
            )}
          </article>
        ))
      ) : (
        <p className="cmp-empty">Choose material and ask your first question.</p>
      )}
    </ToolPage>
  );
}
