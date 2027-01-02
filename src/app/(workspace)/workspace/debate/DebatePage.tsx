'use client';

import { useEffect, useState } from 'react';
import type { debate, debate_review } from '../../../../modules/study/debate';
import { Icon } from '../../_components/Icon';
import ToolPage from '../../_components/ToolPage';
import { createToolState, jsonRequest, toolRequest, ToolRequestError, useTopicPrefill, type ToolNavigation } from '../report/studio-artifacts';
import { AiButton } from '@/components/pagelm/ai-button';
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
    <div className="dbt-amoled-root">
      <style>{`
        .dbt-amoled-root{min-height:100%;background:#000000;color:#f5f5f5;}
        .dbt-stack{display:flex;flex-direction:column;gap:16px;}
        .dbt-card{background:#080809;border:1px solid #222225;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:14px;}
        .dbt-form-grid{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:end;}
        .dbt-field{display:flex;flex-direction:column;gap:6px;min-width:0;}
        .dbt-label{font-size:12px;font-weight:500;color:#b0b0b8;}
        .dbt-input,.dbt-textarea{width:100%;min-width:0;background:#050506;border:1px solid #242428;border-radius:10px;color:#f5f5f5;font:inherit;font-size:13.5px;line-height:1.5;padding:10px 12px;outline:none;transition:border-color 140ms ease;}
        .dbt-textarea{min-height:112px;resize:vertical;}
        .dbt-input:focus,.dbt-textarea:focus{border-color:#52525b;}
        .dbt-stance{display:inline-flex;gap:3px;padding:3px;border-radius:10px;background:#050506;border:1px solid #242428;}
        .dbt-stance-btn{appearance:none;border:0;background:transparent;color:#8a8a92;font:inherit;font-size:12.5px;font-weight:500;padding:7px 14px;border-radius:7px;cursor:pointer;transition:background 140ms ease,color 140ms ease;}
        .dbt-stance-btn[aria-pressed="true"]{background:#f5f5f5;color:#050506;font-weight:600;}
        .dbt-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;}
        .dbt-empty{padding:22px 18px;border-radius:14px;border:1px dashed #242428;background:#050506;color:#9a9aa2;font-size:13px;line-height:1.55;}
        .dbt-empty strong{display:block;color:#f5f5f5;font-size:14px;margin-bottom:4px;font-weight:600;}
        .dbt-amoled-root .debate-panel{background:#080809;border:1px solid #222225;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:12px;}
        .dbt-amoled-root .debate-panel header{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-bottom:10px;border-bottom:1px solid #1e1e22;}
        .dbt-amoled-root .debate-panel header h2{margin:0;font-size:17px;font-weight:600;color:#f5f5f5;}
        .dbt-amoled-root .debate-panel header span{font-size:12px;color:#8a8a92;}
        .dbt-amoled-root .debate-thread{display:flex;flex-direction:column;gap:10px;}
        .dbt-amoled-root .debate-turn{padding:12px 14px;border-radius:11px;border:1px solid #1e1e22;background:#050506;}
        .dbt-amoled-root .debate-turn.user{border-left:2.5px solid #f5f5f5;}
        .dbt-amoled-root .debate-turn.assistant{border-left:2.5px solid #52525b;}
        .dbt-amoled-root .debate-turn small{display:block;font-size:11px;color:#8a8a92;margin-bottom:4px;font-weight:600;}
        .dbt-amoled-root .debate-turn p{margin:0;font-size:13.5px;line-height:1.55;color:#e8e8ee;white-space:pre-wrap;}
        .dbt-amoled-root .debate-review{padding:14px;border-radius:11px;border:1px solid #242428;background:#050506;display:flex;flex-direction:column;gap:8px;}
        .dbt-amoled-root .debate-review h3{margin:0;font-size:14px;color:#f5f5f5;}
        .dbt-amoled-root .debate-history{background:#080809;border:1px solid #222225;border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:10px;}
        .dbt-amoled-root .debate-history .section-title{margin:0;font-size:13.5px;font-weight:600;color:#f5f5f5;}
        .dbt-amoled-root .history-row{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;border:1px solid #1e1e22;background:#050506;}
        .dbt-amoled-root .history-row .row{flex:1;display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;background:transparent;border:0;color:#f5f5f5;cursor:pointer;padding:2px 0;}
        .dbt-amoled-root .history-row small{display:block;font-size:11.5px;color:#8a8a92;margin-top:2px;text-transform:capitalize;}
        .dbt-amoled-root .action.secondary{background:#101012 !important;border:1px solid #252529 !important;color:#ececf0 !important;border-radius:9px !important;padding:8px 12px !important;font-size:12.5px !important;}
        .dbt-amoled-root .action.secondary:hover:not(:disabled){background:#18181b !important;border-color:#3a3a42 !important;color:#ffffff !important;}
        @media(max-width:640px){.dbt-form-grid{grid-template-columns:minmax(0,1fr);}}
      `}</style>
      <ToolPage back={() => navigate('practice')} title="Debate" description="Stress-test a position, exchange rebuttals, and review argument strength">
        <div className="react-study-tool debate-tool dbt-stack">
          <form id="liveDebateStart" className="dbt-card" onSubmit={event => { event.preventDefault(); start(); }}>
            <div className="dbt-form-grid">
              <label className="dbt-field">
                <span className="dbt-label">Motion</span>
                <input
                  className="dbt-input"
                  name="topic"
                  maxLength={4000}
                  placeholder="e.g. Nuclear power should anchor grid decarbonisation"
                  required
                  disabled={disabled}
                  value={topic}
                  onChange={event => state.update({ topic: event.target.value })}
                />
              </label>
              <div className="dbt-field">
                <span className="dbt-label">Your stance</span>
                <div className="dbt-stance" role="group" aria-label="Your position">
                  <button
                    type="button"
                    className="dbt-stance-btn"
                    aria-pressed={position === 'for'}
                    disabled={disabled}
                    onClick={() => state.update({ position: 'for' })}
                  >
                    For
                  </button>
                  <button
                    type="button"
                    className="dbt-stance-btn"
                    aria-pressed={position === 'against'}
                    disabled={disabled}
                    onClick={() => state.update({ position: 'against' })}
                  >
                    Against
                  </button>
                </div>
              </div>
            </div>
            <div className="dbt-actions">
              <span style={{ fontSize: 12, color: '#85858c' }}>PageLM takes the opposing stance and probes weak premises.</span>
              <AiButton
                variant="solid"
                loadingLabel={['Opening motion', 'Framing counter']}
                doneLabel="Debate opened"
                disabled={disabled || !topic.trim()}
                onClick={() => start()}
              >
                Start debate
              </AiButton>
            </div>
          </form>

          {error && <p role="alert" style={{ margin: 0, padding: '10px 12px', borderRadius: 10, border: '1px solid #52252d', background: '#100709', color: '#f5aeb6', fontSize: 13 }}>{error}</p>}
          {busy ? <GenStatus label="Generating debate" /> : loading && <p role="status" style={{ color: '#8a8a92', fontSize: 13 }}>Loading debates…</p>}

          {current ? (
            <Discussion current={current} />
          ) : (
            <div className="dbt-empty">
              <strong>No active debate</strong>
              Propose a motion above and choose For or Against, or reopen a recent debate below.
            </div>
          )}

          {active && current && (
            <form id="liveDebateArgument" className="dbt-card" onSubmit={event => { event.preventDefault(); round('argue'); }}>
              <label className="dbt-field">
                <span className="dbt-label">Your argument</span>
                <textarea
                  id="debateText"
                  className="dbt-textarea editor"
                  name="argument"
                  maxLength={10000}
                  placeholder="State your claim, evidence, and response to the counterargument…"
                  disabled={disabled}
                  value={argument}
                  onChange={event => state.update({ argument: event.target.value })}
                />
              </label>
              <div className="dbt-actions">
                <button className="action secondary" type="button" disabled={disabled || !current.messages.length} onClick={() => round('analyze')}>
                  <Icon name="check" size={16} /> End and review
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
              </div>
            </form>
          )}

          {current && !active && !current.analysis && !!current.messages.length && (
            <div>
              <AiButton variant="solid" loadingLabel={['Reviewing transcript']} doneLabel="Reviewed" disabled={disabled} onClick={() => round('analyze')}>
                Review debate
              </AiButton>
            </div>
          )}

          {listError && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <p role="alert" style={{ margin: 0, color: '#f5aeb6', fontSize: 13 }}>{listError}</p>
              <button className="action secondary" type="button" disabled={!ready || busy} onClick={() => state.update({ revision: revision + 1 })}>Try again</button>
            </div>
          )}

          {(history.length > 0 || next) && (
            <section className="debate-history">
              <h2 className="section-title">Recent debates</h2>
              <div className="list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {history.map(item => (
                  <div className="library-row history-row" key={item.id}>
                    <button className="row" type="button" disabled={disabled} onClick={() => void run(async () => {
                      state.update({ current: await loadDebate(item.id), argument: '' });
                    }, 'Could not open debate.')}>
                      <span className="grow"><strong>{item.topic}</strong><small>{item.position}</small></span><Icon name="chevron" size={15} />
                    </button>
                    <button className="icon-button" type="button" title="Delete debate" aria-label={`Delete ${item.topic}`} disabled={disabled} onClick={() => remove(item)}>
                      <Icon name="trash" size={16} />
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
    </div>
  );
}
