'use client';

import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';

const quiz_schema = z.array(z.object({ id: z.number().int(), question: z.string(), options: z.array(z.string()).length(4), correct: z.number().int().min(1).max(4), hint: z.string(), explanation: z.string() })).length(5);
type item = z.infer<typeof quiz_schema>[number];

export default function Quiz({ requested_topic }: { requested_topic: { topic: string } | null }) {
  const [topic, set_topic] = useState(''), [items, set_items] = useState<item[]>([]), [index, set_index] = useState(0);
  const [answers, set_answers] = useState<Record<number, number>>({}), [checked, set_checked] = useState<Record<number, boolean>>({});
  const [hint, set_hint] = useState(false), [finished, set_finished] = useState(false), [busy, set_busy] = useState(false), [error, set_error] = useState('');
  const socket = useRef<WebSocket | null>(null), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; socket.current?.close(); }; }, []);
  useEffect(() => { if (requested_topic) set_topic(requested_topic.topic); }, [requested_topic]);
  const generate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (busy || !topic.trim()) return;
    set_busy(true); set_error(''); set_items([]); set_answers({}); set_checked({}); set_index(0); set_hint(false); set_finished(false);
    try {
      const session = await fetch('/chats', { cache: 'no-store' });
      if (!session.ok) throw new Error('Could not start a session.');
      const res = await fetch('/quiz', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic }) });
      if (!res.ok) throw new Error('Could not start the quiz. Try again.');
      const data = await res.json();
      if (!mounted.current) return;
      const url = new URL(data.stream, window.location.href); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(url); socket.current = ws;
      let received = false, failed = false;
      ws.onmessage = event => {
        try {
          const value = JSON.parse(event.data);
          if (value.type === 'quiz') { const parsed = quiz_schema.safeParse(value.quiz); if (!parsed.success) throw new Error('invalid quiz'); received = true; set_items(parsed.data); }
          if (value.type === 'error') { failed = true; set_error('Could not generate the quiz. Check your model settings and try again.'); }
        } catch { failed = true; set_error('Could not read the generated quiz.'); }
      };
      ws.onerror = () => { failed = true; if (mounted.current) set_error('The connection was interrupted. Try again.'); };
      ws.onclose = () => { if (!mounted.current) return; if (!received && !failed) set_error('The connection closed before the quiz was ready.'); set_busy(false); socket.current = null; };
    } catch (err) { if (mounted.current) { set_busy(false); set_error(err instanceof Error ? err.message : 'Could not start the quiz.'); } }
  };
  const change = (next: number) => { set_index(next); set_hint(false); };
  const current = items[index], picked = answers[index], is_checked = !!checked[index];
  const correct = items.filter((item, i) => answers[i] === item.correct - 1 && checked[i]).length;
  return <div className="study-page"><div className="study-heading"><div><p>Study tools</p><h1>Practice quiz</h1><span>Check your understanding and learn from each answer.</span></div></div>
    <form className="quiz-start" onSubmit={generate}><label htmlFor="quiz-topic">What would you like to practise?</label><div><input id="quiz-topic" value={topic} onChange={event => set_topic(event.target.value)} placeholder="e.g. cellular respiration" maxLength={4000} disabled={busy} /><button type="submit" disabled={busy || !topic.trim()}>{busy ? 'Generating…' : items.length ? 'New quiz' : 'Generate quiz'}</button></div></form>
    {busy && <p className="working" role="status"><i /> Creating your questions…</p>}{error && <p className="error" role="alert">{error}</p>}
    {finished ? <section className="quiz-result"><h2>Session complete</h2><p className="quiz-score">{correct} / {items.length}</p><p>Review the explanations below, or generate another quiz.</p>{items.map((item, i) => <div className="quiz-review" key={item.id}><b>{answers[i] === item.correct - 1 && checked[i] ? '✓' : '○'} &nbsp; {item.question}</b><p>{item.explanation}</p></div>)}</section> : current && <div className="quiz-layout"><section className="quiz-card"><div className="flash-progress"><span>Question {index + 1} of {items.length}</span><span>{Object.keys(checked).length} checked</span></div><div className="quiz-meter"><i style={{ width: `${Object.keys(checked).length / items.length * 100}%` }} /></div><h2>{current.question}</h2><div className="quiz-options">{current.options.map((option, i) => <button type="button" key={i} disabled={is_checked} className={`${picked === i ? 'picked ' : ''}${is_checked && i === current.correct - 1 ? 'right' : ''}`} onClick={() => set_answers(current => ({ ...current, [index]: i }))}><span>{String.fromCharCode(65 + i)}</span>{option}</button>)}</div>{hint && !is_checked && <div className="takeaway"><b>Hint</b><p>{current.hint}</p></div>}{is_checked && <div className="takeaway" role="status"><b>{picked === current.correct - 1 ? 'Correct' : 'Not quite'}</b><p>{current.explanation}</p></div>}<div className="quiz-controls"><button type="button" onClick={() => set_hint(!hint)} disabled={is_checked}>Hint</button><button type="button" onClick={() => change(index - 1)} disabled={!index}>Previous</button><span />{is_checked ? <button type="button" className="primary" onClick={() => index === items.length - 1 ? set_finished(true) : change(index + 1)}>{index === items.length - 1 ? 'View results' : 'Next question →'}</button> : <button type="button" className="primary" disabled={picked === undefined} onClick={() => set_checked(current => ({ ...current, [index]: true }))}>Check answer</button>}</div></section><aside className="quiz-navigator"><b>Question navigator</b><div>{items.map((item, i) => <button type="button" key={item.id} className={i === index ? 'active' : checked[i] ? 'answered' : ''} onClick={() => change(i)} aria-label={`Question ${i + 1}`}>{i + 1}</button>)}</div><p>{Object.keys(checked).length} of {items.length} checked</p><button type="button" className="finish" onClick={() => set_finished(true)}>Finish session</button></aside></div>}
  </div>;
}
