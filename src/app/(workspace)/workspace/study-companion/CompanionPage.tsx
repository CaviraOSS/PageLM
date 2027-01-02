'use client';

import { MessageCircle } from 'lucide-react';
import ToolPage from '../../_components/ToolPage';
import { Field, Notice, Panel, Toolbar } from '@/components/pagelm/page-kit';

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
.cmp-turn { display: grid; gap: 10px; }
.cmp-turn p { margin: 0; max-width: 72ch; font-size: 13.5px; line-height: 1.7; color: #b5b5b5; white-space: pre-wrap; }
.cmp-card { display: grid; gap: 6px; padding: 12px 0 0; border-top: 1px solid #252525; }
.cmp-card strong { display: block; font-size: 13px; font-weight: 600; color: #f5f5f5; }
.cmp-card span { display: block; font-size: 13px; line-height: 1.6; color: #b5b5b5; }
.cmp-card button { justify-self: start; }
.cmp-editor { min-height: 220px; font-family: var(--lm-mono, ui-monospace, monospace); font-size: 12.5px; }
`;

export default function CompanionPage({ model }: { model: CompanionModel }) {
  return (
    <ToolPage
      accent="amber"
      icon={<MessageCircle size={20} strokeWidth={1.6} />}
      back={model.back}
      title="Study companion"
      description="Ask questions grounded in your study material"
    >
      <style>{CSS}</style>
      <Panel>
        <form
          id="liveCompanionForm"
          className="cmp-form"
          onSubmit={event => {
            event.preventDefault();
            model.submit();
          }}
        >
          <Field label="Study material">
            <select name="mode" value={model.mode} disabled={model.busy} onChange={event => model.change('mode', event.target.value)}>
              <option value="text">Pasted text</option>
              <option value="file">Planner attachment</option>
            </select>
          </Field>

          {model.mode === 'text' ? (
            <Field label="Material">
              <textarea
                id="companionText"
                name="source"
                className="editor cmp-editor"
                maxLength={50000}
                placeholder="Paste your notes or an excerpt…"
                disabled={model.busy}
                value={model.source}
                onChange={event => model.change('source', event.target.value)}
              />
            </Field>
          ) : (
            <>
              <Field label="Planner attachment">
                <select name="file" disabled={model.busy} value={model.file} onChange={event => model.change('file', event.target.value)}>
                  <option value="">Choose a file</option>
                  {model.sources.map(source => (
                    <option key={source.task_id + ':' + source.id} value={'/tasks/' + source.task_id + '/files/' + source.id}>
                      {source.task} · {source.name}
                    </option>
                  ))}
                </select>
              </Field>
              {!model.sources.length && <p className="pl-hint">{model.sourcesError || 'Add a source to a planner task first.'}</p>}
            </>
          )}

          <Field label="Question">
            <textarea
              name="question"
              className="editor"
              maxLength={10000}
              placeholder="Ask about your material…"
              disabled={model.busy}
              value={model.question}
              onChange={event => model.change('question', event.target.value)}
            />
          </Field>

          <Toolbar>
            <button className="pl-btn pl-btn--solid" type="submit" disabled={model.busy}>
              {model.busy ? 'Working…' : 'Ask companion'}
            </button>
          </Toolbar>
        </form>
        {model.error ? <Notice tone="error">{model.error}</Notice> : null}
      </Panel>

      {model.turns.length ? (
        model.turns.map((turn, turnIndex) => (
          <Panel key={turnIndex} title={turn.question}>
            <article className="cmp-turn">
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
                        className="pl-btn pl-btn--sm"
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
          </Panel>
        ))
      ) : (
        <p className="pl-hint">Choose material and ask your first question.</p>
      )}
      <style>{`.cmp-form { display: grid; gap: 14px; }`}</style>
    </ToolPage>
  );
}
