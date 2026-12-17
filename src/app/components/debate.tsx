'use client';

import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';

const list_schema = z.array(z.object({ id: z.uuid(), topic: z.string(), position: z.enum(['for', 'against']) }));
const analysis_schema = z.object({ winner: z.enum(['user', 'ai', 'draw']), reason: z.string(), userStrengths: z.array(z.string()), aiStrengths: z.array(z.string()), userWeaknesses: z.array(z.string()), aiWeaknesses: z.array(z.string()), keyMoments: z.array(z.string()), overallAssessment: z.string() });
const session_schema = z.object({ id: z.uuid(), topic: z.string(), position: z.enum(['for', 'against']), status: z.enum(['active', 'user_surrendered', 'ai_conceded', 'completed']).optional(), winner: z.enum(['user', 'ai', 'draw']).optional(), messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })), analysis: analysis_schema.optional() });
type session = z.infer<typeof session_schema>;
type review = z.infer<typeof analysis_schema>;

export default function Debate() {
  const [list, set_list] = useState<z.infer<typeof list_schema>>([]), [current, set_current] = useState<session | null>(null);
  const [topic, set_topic] = useState(''), [position, set_position] = useState<'for' | 'against'>('for'), [argument, set_argument] = useState('');
  const [busy, set_busy] = useState(false), [error, set_error] = useState('');
  const socket = useRef<WebSocket | null>(null), mounted = useRef(true);
  const load_list = async () => {
    const res = await fetch('/debates', { cache: 'no-store' });
    if (!res.ok) throw new Error('Could not load debates.');
    const data = await res.json(); return list_schema.parse(data.debates);
  };
  const load = async (id: string) => {
    const res = await fetch(`/debate/${id}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('Could not open debate.');
    const data = await res.json(); return session_schema.parse(data.session);
  };
  useEffect(() => {
    mounted.current = true;
    void load_list().then(data => { if (mounted.current) set_list(data); }).catch(() => { if (mounted.current) set_error('Could not load debates.'); });
    return () => { mounted.current = false; socket.current?.close(); };
  }, []);
  const open = async (id: string) => {
    if (busy) return;
    set_busy(true); set_error('');
    try { const data = await load(id); if (mounted.current) { set_current(data); set_argument(''); } }
    catch { if (mounted.current) set_error('Could not open debate.'); }
    finally { if (mounted.current) set_busy(false); }
  };
  const start = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (busy || !topic.trim()) return;
    set_busy(true); set_error('');
    try {
      const res = await fetch('/debate/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic, position }) });
      if (!res.ok) throw new Error('Could not start debate.');
      const data = await res.json(), id = z.uuid().parse(data.debateId);
      const [value, entries] = await Promise.all([load(id), load_list()]);
      if (mounted.current) { set_current(value); set_list(entries); set_topic(''); set_argument(''); }
    } catch { if (mounted.current) set_error('Could not start debate.'); }
    finally { if (mounted.current) set_busy(false); }
  };
  const run = async (action: 'argue' | 'analyze') => {
    if (!current || busy || (action === 'argue' && !argument.trim())) return;
    const id = current.id;
    set_busy(true); set_error('');
    try {
      const url = new URL(action === 'argue' ? '/ws/debate' : '/ws/debate/analyze', window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'; url.searchParams.set('debateId', id);
      const ws = new WebSocket(url); socket.current = ws;
      await new Promise<review | null>((resolve, reject) => {
        let posted = false, settled = false;
        const finish = (err?: Error, value: review | null = null) => {
          if (settled) return; settled = true; clearTimeout(timer); ws.close();
          if (err) reject(err); else resolve(value);
        };
        const timer = setTimeout(() => finish(new Error('The response took too long. Reopen the debate to check it.')), 75000);
        ws.onopen = () => {
          void fetch(`/debate/${id}/${action}`, { method: 'POST', ...(action === 'argue' ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ argument }) } : {}) }).then(res => {
            if (!res.ok) finish(new Error(res.status === 429 ? 'This debate is busy. Try again shortly.' : 'Could not start the debate response.'));
            else posted = true;
          }).catch(() => finish(new Error('Could not start the debate response.')));
        };
        ws.onmessage = event => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'error') finish(new Error('The debate response failed.'));
            if (action === 'argue' && (data.type === 'ai_complete' || data.type === 'ai_concede')) finish();
            if (action === 'analyze' && data.type === 'complete') finish(undefined, analysis_schema.parse(data.analysis));
          } catch { finish(new Error('Could not read the debate response.')); }
        };
        ws.onerror = () => finish(new Error('The debate connection was interrupted.'));
        ws.onclose = () => { if (!settled) finish(new Error(posted ? 'The connection closed before the response was ready.' : 'Could not connect to the debate.')); };
      });
      const updated = await load(id);
      if (mounted.current) { set_current(updated); if (action === 'argue') set_argument(''); }
    } catch (err) {
      if (mounted.current) {
        set_error(err instanceof Error ? err.message : 'Debate failed.');
        try { const updated = await load(id); if (mounted.current) set_current(updated); } catch { /* keep the last known session */ }
      }
    } finally { socket.current = null; if (mounted.current) set_busy(false); }
  };
  return <div className="study-page"><div className="study-heading"><div><p>Study tools</p><h1>Debate</h1><span>Test a position and examine the arguments.</span></div></div>
    <div className="debate-layout"><section className="notes-form"><form onSubmit={start}><label>Motion<input value={topic} onChange={event => set_topic(event.target.value)} maxLength={4000} placeholder="e.g. Renewable energy should replace fossil fuels" disabled={busy} /></label><label>Your position<select value={position} onChange={event => set_position(event.target.value === 'against' ? 'against' : 'for')} disabled={busy}><option value="for">For</option><option value="against">Against</option></select></label><button type="submit" disabled={busy || !topic.trim()}>Start debate</button></form>
      {list.length > 0 && <div className="debate-history"><h2>Recent debates</h2>{list.map(item => <button type="button" key={item.id} disabled={busy} onClick={() => void open(item.id)}>{item.topic}<small>{item.position}</small></button>)}</div>}</section>
    <section className="debate-main">{current ? <><div className="takeaway"><b>Motion · You are {current.position}</b><p>{current.topic}</p></div><div className="debate-log">{current.messages.length ? current.messages.map((message, i) => <article key={i}><small>{message.role === 'user' ? 'You' : 'Opponent'}</small><p>{message.content}</p></article>) : <p>Make the opening argument.</p>}</div>
      {current.status && current.status !== 'active' ? <><p className="notes-hint">Debate ended{current.winner ? ` · ${current.winner === 'draw' ? 'Draw' : current.winner === 'user' ? 'You won' : 'Opponent won'}` : ''}.</p>{!current.analysis && current.messages.length > 0 && <div className="debate-actions"><button type="button" onClick={() => void run('analyze')} disabled={busy}>Review debate</button></div>}</> : <form onSubmit={event => { event.preventDefault(); void run('argue'); }}><label htmlFor="argument" className="sr-only">Your argument</label><textarea id="argument" value={argument} onChange={event => set_argument(event.target.value)} maxLength={10000} rows={5} placeholder="Write your argument…" disabled={busy} /><div className="debate-actions"><button type="submit" disabled={busy || !argument.trim()}>Submit argument</button><button type="button" onClick={() => void run('analyze')} disabled={busy || !current.messages.length}>End and review</button></div></form>}
      {current.analysis && <div className="debate-review"><h2>Review</h2><p>{current.analysis.reason}</p>{([['Your strengths', current.analysis.userStrengths], ['Ways to improve', current.analysis.userWeaknesses], ['Opponent strengths', current.analysis.aiStrengths], ['Opponent weaknesses', current.analysis.aiWeaknesses], ['Key moments', current.analysis.keyMoments]] as const).map(([heading, items]) => items.length > 0 && <div key={heading}><h3>{heading}</h3><ul>{items.map((text, i) => <li key={i}>{text}</li>)}</ul></div>)}<p>{current.analysis.overallAssessment}</p></div>}</> : <p className="notes-hint">Start a debate or open a previous one.</p>}
      {busy && <p className="working" role="status"><i /> Working…</p>}{error && <p className="error" role="alert">{error}</p>}</section></div>
  </div>;
}
