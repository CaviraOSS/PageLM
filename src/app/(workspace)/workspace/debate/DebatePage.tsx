'use client';

import { useEffect, useState } from 'react';
import type { debate, debate_review } from '../../../../modules/study/debate';
import { Icon } from '../../_components/Icon';
import ToolPage from '../../_components/ToolPage';
import { createToolState, jsonRequest, toolRequest, ToolRequestError, useTopicPrefill, type ToolNavigation } from '../report/studio-artifacts';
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
    <>
      <h2>Review</h2><p>{review.reason}</p>
      {groups.map(([heading, items]) => !!items?.length && <section key={heading}><h3>{heading}</h3><ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul></section>)}
      <p>{review.overallAssessment}</p>
    </>
  );
}

function Discussion({ current }: { current: debate }) {
  const outcome = current.winner === 'draw' ? 'Draw' : current.winner === 'user' ? 'You won' : 'Opponent won';
  return (
    <div className="lesson debate-discussion">
      <h2>{current.topic}</h2><p>Your position: {current.position}</p>
      {current.messages.length ? current.messages.map((message, index) => <article key={index}><h3>{message.role === 'user' ? 'You' : 'Opponent'}</h3><p>{message.content}</p></article>)
        : <p>Make the opening argument.</p>}
      {current.status && current.status !== 'active' && <p>Debate ended{current.winner && ` · ${outcome}`}.</p>}
      {current.analysis && <Review review={current.analysis} />}
    </div>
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
    <ToolPage back={() => navigate('practice')} title="Debate" description="Test a position and examine the arguments">
      <div className="react-study-tool debate-tool">
        <form id="liveDebateStart" className="live-card-form" onSubmit={event => { event.preventDefault(); start(); }}>
          <label>Motion<input name="topic" maxLength={4000} placeholder="What would you like to debate?" required disabled={disabled}
            value={topic} onChange={event => state.update({ topic: event.target.value })} /></label>
          <label>Your position<select name="position" disabled={disabled} value={position} onChange={event => state.update({ position: event.target.value as debate['position'] })}>
            <option value="for">For</option><option value="against">Against</option>
          </select></label>
          <button className="action primary" type="submit" disabled={disabled}>Start debate</button>
        </form>
        {error && <p role="alert">{error}</p>}
        {busy ? <GenStatus label="Generating debate" /> : loading && <p role="status">Loading debates…</p>}
        {current ? <Discussion current={current} /> : <p>Start a debate or open a previous one.</p>}
        {active && current && (
          <form id="liveDebateArgument" className="live-card-form" onSubmit={event => { event.preventDefault(); round('argue'); }}>
            <label>Your argument<textarea id="debateText" className="editor" name="argument" maxLength={10000} placeholder="Write your argument…"
              disabled={disabled} value={argument} onChange={event => state.update({ argument: event.target.value })} /></label>
            <div className="bottom-actions">
              <button className="action primary" type="submit" disabled={disabled || !argument.trim()}>Submit argument</button>
              <button className="action secondary" type="button" disabled={disabled || !current.messages.length} onClick={() => round('analyze')}><Icon name="check" size={17} /> End and review</button>
            </div>
          </form>
        )}
        {current && !active && !current.analysis && !!current.messages.length && (
          <button className="action secondary" type="button" disabled={disabled} onClick={() => round('analyze')}><Icon name="check" size={17} /> Review debate</button>
        )}
        {listError && <><p role="alert">{listError}</p><button className="action secondary" type="button" disabled={!ready || busy} onClick={() => state.update({ revision: revision + 1 })}>Try again</button></>}
        {(history.length > 0 || next) && (
          <section className="debate-history">
            <h2 className="section-title">Recent debates</h2>
            <div className="list">
              {history.map(item => (
                <div className="library-row history-row" key={item.id}>
                  <button className="row" type="button" disabled={disabled} onClick={() => void run(async () => {
                    state.update({ current: await loadDebate(item.id), argument: '' });
                  }, 'Could not open debate.')}>
                    <span className="grow"><strong>{item.topic}</strong><small>{item.position}</small></span><Icon name="chevron" size={15} />
                  </button>
                  <button className="icon-button" type="button" title="Delete debate" aria-label={`Delete ${item.topic}`} disabled={disabled} onClick={() => remove(item)}>
                    <Icon name="trash" size={17} />
                  </button>
                </div>
              ))}
            </div>
            {next && <button className="action secondary" type="button" disabled={disabled} onClick={() => void run(async () => {
              const data = await listDebates(next);
              const seen = new Set(state.get().history.map(item => item.id));
              state.update({ history: [...state.get().history, ...data.debates.filter(item => !seen.has(item.id))], next: data.next });
            }, 'Could not load more debates.')}>Load more</button>}
          </section>
        )}
      </div>
    </ToolPage>
  );
}
