'use client';

import { useEffect, useState } from 'react';
import type { debate, debate_review } from '../../../../modules/study/debate';
import { Icon } from '../../_components/Icon';
import ToolPage from '../../_components/ToolPage';
import { createToolState, jsonRequest, toolRequest, ToolRequestError, useTopicPrefill, type ToolNavigation } from '../report/studio-artifacts';
import { AiButton } from '@/components/pagelm/ai-button';
import { Field, Notice, Panel, Toolbar } from '@/components/pagelm/page-kit';
import { GenStatus } from '../_studio/gen-status';

type Summary = Pick<debate, 'id' | 'topic' | 'position'>;
type DebateList = { debates: Summary[]; next: string | null };
type Round = 'argue' | 'analyze';
const state = createToolState({
  topic: '', position: 'for' as debate['position'], argument: '',
  current: null as debate | null, history: [] as Summary[], next: null as string | null,
  busy: false, error: '', revision: 0,
});

function debatePath(id: string) {
  return `/debate/${encodeURIComponent(id)}`;
}

async function loadDebate(id: string) {
  const fallback = 'Could not open debate.';
  const { session } = await toolRequest<{ session: debate }>(debatePath(id), fallback);
  if (!session || session.id !== id || typeof session.topic !== 'string' ||
      !['for', 'against'].includes(session.position) || !Array.isArray(session.messages) ||
      !session.messages.every(message => ['user', 'assistant'].includes(message.role) && typeof message.content === 'string')) throw new Error(fallback);
  return session;
}

async function listDebates(before?: string, signal?: AbortSignal) {
  const fallback = before ? 'Could not load more debates.' : 'Could not load debates.';
  const data = await toolRequest<DebateList>(`/debates${before ? `?before=${encodeURIComponent(before)}` : ''}`, fallback, { signal });
  if (!Array.isArray(data.debates) || (data.next != null && !/^(0|[1-9]\d{0,15}):[a-f0-9-]{36}$/i.test(data.next))) throw new Error(fallback);
  return { ...data, next: data.next ?? null };
}

function submitRound(id: string, operation: Round, argument: string) {
  const url = new URL(operation === 'argue' ? '/ws/debate' : '/ws/debate/analyze', window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('debateId', id);
  const socket = new WebSocket(url);

  return new Promise<void>((resolve, reject) => {
    let posted = false;
    const controller = new AbortController();
    const finish = (error?: string) => {
      clearTimeout(timer);
      socket.onopen = socket.onclose = socket.onmessage = socket.onerror = null;
      controller.abort();
      socket.close();
      if (error) reject(new Error(error));
      else resolve();
    };
    const timer = setTimeout(() => finish('The response took too long. Reopen the debate to check it.'), 75000);
    socket.onopen = () => {
      const options = operation === 'argue' ? jsonRequest({ argument }) : { method: 'POST' };
      void fetch(`${debatePath(id)}/${operation}`, { ...options, signal: controller.signal }).then(response => {
        if (controller.signal.aborted) return;
        if (!response.ok) finish(response.status === 429 ? 'This debate is busy. Try again shortly.' : 'Could not start the debate response.');
        else posted = true;
      }).catch(() => {
        if (!controller.signal.aborted) finish('Could not start the debate response.');
      });
    };
    socket.onmessage = event => {
      try {
        const { type } = JSON.parse(event.data);
        if (type === 'error') finish('The debate response failed.');
        else if ((operation === 'argue' && (type === 'ai_complete' || type === 'ai_concede')) ||
                 (operation === 'analyze' && type === 'complete')) finish();
      } catch {
        finish('Could not read the debate response.');
      }
    };
    socket.onerror = () => finish('The debate connection was interrupted.');
    socket.onclose = () => finish(posted ? 'The connection closed before the response was ready.' : 'Could not connect to the debate.');
  });
}

async function run(operation: () => Promise<void>, fallback: string) {
  if (state.get().busy) return;
  state.update({ busy: true, error: '' });
  try {
    await operation();
  } catch (error) {
    state.update({ error: error instanceof Error && !(error instanceof SyntaxError) ? error.message : fallback });
  } finally {
    state.update({ busy: false });
  }
}

function Review({ review }: { review: debate_review }) {
  const groups = [
    ['Your strengths', review.userStrengths], ['Ways to improve', review.userWeaknesses],
    ['Opponent strengths', review.aiStrengths], ['Opponent weaknesses', review.aiWeaknesses], ['Key moments', review.keyMoments],
  ] as const;
  return (
    <div className="dbt-review">
      <h2>Review</h2>
      <p>{review.reason}</p>
      {groups.map(([heading, items]) => !!items?.length && (
        <section key={heading}>
          <h3>{heading}</h3>
          <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </section>
      ))}
      <p>{review.overallAssessment}</p>
    </div>
  );
}

function Discussion({ current }: { current: debate }) {
  const outcome = current.winner === 'draw' ? 'Draw' : current.winner === 'user' ? 'You won' : 'Opponent won';
  return (
    <Panel title={current.topic} note={`Your position: ${current.position}`}>
      {current.messages.length ? (
        <div className="dbt-thread">
          {current.messages.map((message, index) => (
            <article key={index} className={`dbt-turn dbt-turn--${message.role}`}>
              <small>{message.role === 'user' ? 'You' : 'Opponent'}</small>
              <p>{message.content}</p>
            </article>
          ))}
        </div>
      ) : (
        <p className="pl-hint">Make the opening argument.</p>
      )}
      {current.status && current.status !== 'active' && <p className="pl-hint">Debate ended{current.winner && ` · ${outcome}`}.</p>}
      {current.analysis && <Review review={current.analysis} />}
    </Panel>
  );
}

export default function DebatePage({ ready, navigate }: ToolNavigation) {
  const { topic, position, argument, current, history, next, busy, error, revision } = state.useSnapshot();
  useTopicPrefill(topic => state.update({ topic }));
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const active = current && (!current.status || current.status === 'active');
  const disabled = !ready || busy || loading;

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setListError('');
    void listDebates(undefined, controller.signal).then(data => {
      if (!controller.signal.aborted) state.update({ history: data.debates, next: data.next });
    }).catch(() => {
      if (!controller.signal.aborted) setListError('Could not load debates.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [ready, revision]);

  function start() {
    const { topic, position } = state.get();
    const motion = topic.trim();
    if (!ready || !motion) return;
    const fallback = 'Could not start debate.';
    void run(async () => {
      let id: string;
      try {
        ({ debateId: id } = await toolRequest<{ debateId: string }>('/debate/start', fallback, jsonRequest({ topic: motion, position })));
      } catch (error) {
        if (error instanceof ToolRequestError && error.status === 409) throw new Error('The debate limit is reached. Delete a debate before starting another.');
        throw error;
      }
      if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error('Invalid debate.');
      const current = await loadDebate(id);
      state.update({ current, argument: '', revision: state.get().revision + 1, ...(state.get().topic === topic ? { topic: '' } : {}) });
    }, fallback);
  }

  function round(operation: Round) {
    const { current, argument } = state.get();
    const sent = argument.trim();
    if (!ready || !current || (operation === 'argue' && !sent)) return;
    void run(async () => {
      try {
        await submitRound(current.id, operation, sent);
        state.update({ current: await loadDebate(current.id), ...(operation === 'argue' ? { argument: '' } : {}) });
      } catch (error) {
        try { state.update({ current: await loadDebate(current.id) }); } catch {}
        throw error;
      }
    }, 'Debate failed.');
  }

  function remove(item: Summary) {
    if (!ready || state.get().busy || !window.confirm(`Delete "${item.topic}", its arguments and review, and any unsent argument?`)) return;
    const fallback = 'Could not delete the debate.';
    void run(async () => {
      await toolRequest(debatePath(item.id), fallback, { method: 'DELETE' });
      const { current, history } = state.get();
      state.update({ history: history.filter(row => row.id !== item.id), ...(current?.id === item.id ? { current: null, argument: '' } : {}) });
    }, fallback);
  }

  return (
    <ToolPage
      accent="rose"
      icon={<Icon name="debate" size={20} />}
      back={() => navigate('practice')}
      title="Debate"
      description="Stress-test a position, exchange rebuttals, and review argument strength"
    >
      <Panel>
        <form id="liveDebateStart" className="dbt-start" onSubmit={event => { event.preventDefault(); start(); }}>
          <div className="dbt-form-grid">
            <Field label="Motion">
              <input
                name="topic"
                maxLength={4000}
                placeholder="e.g. Nuclear power should anchor grid decarbonisation"
                required
                disabled={disabled}
                value={topic}
                onChange={event => state.update({ topic: event.target.value })}
              />
            </Field>
            <div className="pl-field">
              <span className="pl-field__label">Your stance</span>
              <div className="dbt-stance" role="group" aria-label="Your position">
                <button type="button" aria-pressed={position === 'for'} disabled={disabled} onClick={() => state.update({ position: 'for' })}>For</button>
                <button type="button" aria-pressed={position === 'against'} disabled={disabled} onClick={() => state.update({ position: 'against' })}>Against</button>
              </div>
            </div>
          </div>
          <Toolbar className="pl-row--between">
            <span className="pl-hint">PageLM takes the opposing stance and probes weak premises.</span>
            <AiButton
              variant="solid"
              loadingLabel={['Opening motion', 'Framing counter']}
              doneLabel="Debate opened"
              disabled={disabled || !topic.trim()}
              onClick={() => start()}
            >
              Start debate
            </AiButton>
          </Toolbar>
        </form>
        {error && <Notice tone="error">{error}</Notice>}
        {busy && <GenStatus label="Generating debate" />}
        {!busy && loading && <p className="pl-hint" role="status">Loading debates…</p>}
      </Panel>

      {current ? (
        <Discussion current={current} />
      ) : (
        <Panel>
          <div className="dbt-empty">
            <strong>No active debate</strong>
            <span>Propose a motion above and choose For or Against, or reopen a recent debate below.</span>
          </div>
        </Panel>
      )}

      {active && current && (
        <Panel title="Your argument">
          <form id="liveDebateArgument" className="dbt-argue" onSubmit={event => { event.preventDefault(); round('argue'); }}>
            <textarea
              id="debateText"
              className="editor"
              name="argument"
              aria-label="Your argument"
              maxLength={10000}
              placeholder="State your claim, evidence, and response to the counterargument…"
              disabled={disabled}
              value={argument}
              onChange={event => state.update({ argument: event.target.value })}
            />
            <Toolbar className="pl-row--between">
              <button className="pl-btn" type="button" disabled={disabled || !current.messages.length} onClick={() => round('analyze')}>
                <Icon name="check" size={15} /> End and review
              </button>
              <AiButton
                variant="solid"
                loadingLabel={['Evaluating claim', 'Writing rebuttal']}
                doneLabel="Sent"
                disabled={disabled || !argument.trim()}
                onClick={() => round('argue')}
              >
                Submit argument
              </AiButton>
            </Toolbar>
          </form>
        </Panel>
      )}

      {current && !active && !current.analysis && !!current.messages.length && (
        <Toolbar>
          <AiButton variant="solid" loadingLabel={['Reviewing transcript']} doneLabel="Reviewed" disabled={disabled} onClick={() => round('analyze')}>
            Review debate
          </AiButton>
        </Toolbar>
      )}

      {listError && (
        <Toolbar>
          <Notice tone="error">{listError}</Notice>
          <button className="pl-btn" type="button" disabled={!ready || busy} onClick={() => state.update({ revision: revision + 1 })}>Try again</button>
        </Toolbar>
      )}

      {(history.length > 0 || next) && (
        <Panel title="Recent debates">
          <ul className="pl-list">
            {history.map(item => (
              <li key={item.id} className="dbt-history-row">
                <button
                  className="dbt-history-open"
                  type="button"
                  disabled={disabled}
                  onClick={() => void run(async () => {
                    state.update({ current: await loadDebate(item.id), argument: '' });
                  }, 'Could not open debate.')}
                >
                  <span>
                    <strong>{item.topic}</strong>
                    <small>{item.position}</small>
                  </span>
                  <Icon name="chevron" size={15} />
                </button>
                <button
                  className="pl-btn pl-btn--sm pl-btn--danger"
                  type="button"
                  title="Delete debate"
                  aria-label={`Delete ${item.topic}`}
                  disabled={disabled}
                  onClick={() => remove(item)}
                >
                  <Icon name="trash" size={15} />
                </button>
              </li>
            ))}
          </ul>
          {next && (
            <button className="pl-btn" type="button" disabled={disabled} onClick={() => void run(async () => {
              const data = await listDebates(next);
              const seen = new Set(state.get().history.map(item => item.id));
              state.update({ history: [...state.get().history, ...data.debates.filter(item => !seen.has(item.id))], next: data.next });
            }, 'Could not load more debates.')}>Load more</button>
          )}
        </Panel>
      )}

      <style>{`
        .dbt-start, .dbt-argue { display: grid; gap: 12px; }
        .dbt-form-grid { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; align-items: end; }
        .dbt-stance { display: inline-flex; gap: 3px; padding: 3px; border-radius: 10px; background: #050506; border: 1px solid #252525; }
        .dbt-stance button { appearance: none; border: 0; background: transparent; color: #858585; font: inherit; font-size: 12.5px; font-weight: 500; padding: 6px 14px; border-radius: 7px; cursor: pointer; }
        .dbt-stance button[aria-pressed='true'] { background: var(--pl-accent); color: #060606; font-weight: 650; }
        .dbt-empty { display: grid; gap: 4px; font-size: 12.5px; color: #858585; line-height: 1.55; }
        .dbt-empty strong { color: #f5f5f5; font-size: 14px; font-weight: 600; }
        .dbt-thread { display: grid; gap: 10px; }
        .dbt-turn { padding: 10px 0 10px 14px; border-left: 2px solid #252525; }
        .dbt-turn--user { border-left-color: var(--pl-accent); }
        .dbt-turn small { display: block; margin-bottom: 3px; font-size: 10.5px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: #858585; }
        .dbt-turn p { margin: 0; font-size: 13.5px; line-height: 1.6; color: #e4e4e8; white-space: pre-wrap; }
        .dbt-review { display: grid; gap: 10px; padding-top: 14px; border-top: 1px solid #252525; }
        .dbt-review h3 { margin-bottom: 4px; }
        .dbt-review p { margin: 0; font-size: 13px; line-height: 1.55; color: #b5b5b5; }
        .dbt-review ul { display: grid; gap: 4px; font-size: 12.5px; color: #d4d4d8; }
        .dbt-history-row { display: flex; align-items: center; gap: 8px; }
        .dbt-history-open { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0; border: 0; background: transparent; color: #f5f5f5; text-align: left; font: inherit; cursor: pointer; }
        .dbt-history-open strong { display: block; font-size: 13px; font-weight: 550; overflow-wrap: anywhere; }
        .dbt-history-open small { display: block; margin-top: 2px; font-size: 11.5px; color: #858585; text-transform: capitalize; }
        @media (max-width: 640px) { .dbt-form-grid { grid-template-columns: minmax(0, 1fr); } }
      `}</style>
    </ToolPage>
  );
}
