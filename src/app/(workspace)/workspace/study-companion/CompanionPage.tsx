'use client';

import { Field, Notice } from '@/components/pagelm/page-kit';
import { Icon } from '../../_components/Icon';
import { Button } from '../../_components/ui-kit/components/motion/button/base';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../_components/ui-kit/components/motion/tabs';
import { BouncyAccordion } from '../../_components/ui-kit/components/motion/bouncy-accordion';
import { StudyEmpty, StudyTool } from '../_study-tool/StudyTool';
import './companion.css';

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
    <StudyTool title="Study companion" back={model.back} className="cmp-page">
      <div className="cmp-layout">
        <aside className="cmp-material" aria-labelledby="companion-material">
          <h2 id="companion-material">Study material</h2>
          <p>Choose what the companion should use to answer your questions.</p>
          <Tabs value={model.mode} onValueChange={mode => model.change('mode', mode)} variant="underline">
            <TabsList aria-label="Study material format" className="cmp-material-tabs">
              <TabsTrigger value="text" disabled={model.busy}>Pasted text</TabsTrigger>
              <TabsTrigger value="file" disabled={model.busy}>Planner attachment</TabsTrigger>
            </TabsList>
            <TabsContent value="text">
              <Field label="Material">
                <textarea id="companionText" name="source" className="study-field cmp-editor" maxLength={50000}
                  placeholder="Paste your notes or an excerpt…" disabled={model.busy} value={model.source}
                  onChange={event => model.change('source', event.target.value)} />
              </Field>
            </TabsContent>
            <TabsContent value="file">
              <Field label="Planner attachment">
                <select name="file" className="study-field" disabled={model.busy} value={model.file} onChange={event => model.change('file', event.target.value)}>
                  <option value="">Choose a file</option>
                  {model.sources.map(source => (
                    <option key={source.task_id + ':' + source.id} value={'/tasks/' + source.task_id + '/files/' + source.id}>
                      {source.task} · {source.name}
                    </option>
                  ))}
                </select>
              </Field>
              {!model.sources.length && <p className="cmp-material-note">{model.sourcesError || 'Add a source to a planner task first.'}</p>}
            </TabsContent>
          </Tabs>
        </aside>
        <section className="cmp-thread" aria-label="Study conversation">
          <ol className="cmp-turns" aria-label="Questions and answers">
            {model.turns.map((turn, turnIndex) => (
                <li key={turnIndex} className="cmp-turn">
                  <p className="cmp-question">{turn.question}</p>
                  <article className="cmp-answer">
                    <span className="cmp-answer__byline"><Icon name="quiz" size={16} /> Companion</span>
                    <p>{turn.result.answer}</p>
                    {!!turn.result.flashcards.length && <>
                      <h3>Suggested flashcards</h3>
                      <BouncyAccordion items={turn.result.flashcards.map((card, cardIndex) => ({
                        id: String(cardIndex),
                        title: card.q,
                        description: <div className="cmp-card">
                          <p>{card.a}</p>
                          <Button type="button" className="study-button" disabled={model.busy || turn.saved.includes(cardIndex)}
                            onClick={() => model.saveCard(turnIndex, cardIndex)}>
                            {turn.saved.includes(cardIndex) ? 'Saved' : 'Save card'}
                          </Button>
                        </div>,
                      }))} />
                    </>}
                  </article>
                </li>
            ))}
          </ol>
          {!model.turns.length && <StudyEmpty icon="chat" title="Ask about your material">Paste an excerpt or choose a Planner attachment, then ask a question.</StudyEmpty>}
          <form
          id="liveCompanionForm"
          className="cmp-form"
          onSubmit={event => {
            event.preventDefault();
            model.submit();
          }}
        >
          <Field label="Question">
            <textarea
              name="question"
              className="study-field"
              maxLength={10000}
              placeholder="Ask about your material…"
              disabled={model.busy}
              value={model.question}
              onChange={event => model.change('question', event.target.value)}
            />
          </Field>

          <div className="cmp-send">
            <span role="status">{model.busy ? 'Reading your material…' : ''}</span>
            <Button className="study-button" data-primary type="submit" disabled={model.busy}>
              {model.busy ? 'Working…' : 'Ask companion'}
              <Icon name="right" size={15} />
            </Button>
          </div>
        </form>
        {model.error ? <Notice tone="error">{model.error}</Notice> : null}
        </section>
      </div>
    </StudyTool>
  );
}
