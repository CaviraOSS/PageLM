'use client';

import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';

const tasks_schema = z.array(z.object({ id: z.uuid(), title: z.string(), files: z.array(z.object({ id: z.uuid(), originalName: z.string() })).optional() }));
const result_schema = z.object({ topic: z.string().max(500), answer: z.string().max(100000), flashcards: z.array(z.object({ q: z.string().max(2000), a: z.string().max(4000), tags: z.array(z.string().max(100)).max(20).optional() })).max(50) });
type result = z.infer<typeof result_schema>;
type turn = { question: string; result: result; saved: number[] };

export default function Companion() {
  const [tasks, set_tasks] = useState<z.infer<typeof tasks_schema>>([]), [mode, set_mode] = useState<'text' | 'file'>('text');
  const [source, set_source] = useState(''), [file, set_file] = useState(''), [question, set_question] = useState(''), [turns, set_turns] = useState<turn[]>([]);
  const [busy, set_busy] = useState(false), [error, set_error] = useState(''), [source_error, set_source_error] = useState('');
  const controller = useRef<AbortController | null>(null), mounted = useRef(true);
  useEffect(() => {
    mounted.current = true; const request = new AbortController();
    void fetch('/tasks', { cache: 'no-store', signal: request.signal }).then(async res => {
      if (!res.ok) throw new Error('load failed');
      const data = await res.json(), tasks = tasks_schema.parse(data.tasks);
      if (mounted.current) set_tasks(tasks);
    }).catch(() => { if (mounted.current && !request.signal.aborted) set_source_error('Could not load planner attachments.'); });
    return () => { mounted.current = false; request.abort(); controller.current?.abort(); };
  }, []);
  const ask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const q = question.trim();
    if (busy || !q || (mode === 'text' ? !source.trim() : !file)) return;
    const history = turns.flatMap(turn => [{ role: 'user', content: turn.question }, { role: 'assistant', content: turn.result.answer.slice(0, 10000) }]).slice(-20);
    const data = { question: q, ...(mode === 'text' ? { documentText: source.trim() } : { filePath: file }), history };
    const encoder = new TextEncoder();
    while (history.length && encoder.encode(JSON.stringify(data)).length > 65536) history.splice(0, Math.min(2, history.length));
    if (encoder.encode(JSON.stringify(data)).length > 65536) { set_error('This material is too large for one request. Shorten the pasted text or use a planner attachment.'); return; }
    const request = new AbortController(); controller.current = request; set_busy(true); set_error('');
    try {
      const res = await fetch('/api/companion/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), signal: request.signal });
      if (!res.ok) throw new Error(res.status === 429 ? 'The companion is busy. Try again shortly.' : res.status === 404 ? 'The source is no longer available.' : 'Could not answer from this material. Check the source and model settings.');
      const body = await res.json(), result = result_schema.safeParse(body.companion);
      if (!result.success) throw new Error('Could not read the companion response.');
      if (mounted.current) { set_turns(current => [...current, { question: q, result: result.data, saved: [] }]); set_question(''); }
    } catch (err) { if (mounted.current && !request.signal.aborted) set_error(err instanceof Error ? err.message : 'Could not answer.'); }
    finally { if (controller.current === request) controller.current = null; if (mounted.current) set_busy(false); }
  };
  const save = async (turn_index: number, card_index: number) => {
    const turn = turns[turn_index], card = turn.result.flashcards[card_index];
    if (busy || turn.saved.includes(card_index) || !card.q.trim() || !card.a.trim()) return;
    set_busy(true); set_error('');
    try {
      const tag = (card.tags?.find(tag => tag.trim()) || turn.result.topic.trim() || 'Study companion').slice(0, 200);
      const res = await fetch('/flashcards', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: card.q, answer: card.a, tag }) });
      if (!res.ok) throw new Error('Could not save the flashcard.');
      if (mounted.current) set_turns(current => current.map((item, i) => i === turn_index ? { ...item, saved: [...item.saved, card_index] } : item));
    } catch { if (mounted.current) set_error('Could not save the flashcard.'); }
    finally { if (mounted.current) set_busy(false); }
  };
  const files = tasks.flatMap(task => (task.files || []).map(item => ({ path: `/tasks/${task.id}/files/${item.id}`, label: `${task.title} · ${item.originalName}` })));
  return <div className="study-page"><div className="study-heading"><div><p>Study tools</p><h1>Study Companion</h1><span>Ask questions grounded in your study material.</span></div></div>
    <div className="companion-layout"><section className="notes-form"><label htmlFor="companion-source">Study material</label><select id="companion-source" value={mode} disabled={busy} onChange={event => { set_mode(event.target.value === 'file' ? 'file' : 'text'); set_turns([]); }}><option value="text">Pasted text</option><option value="file">Planner attachment</option></select>
      {mode === 'text' ? <label>Material<textarea value={source} onChange={event => { set_source(event.target.value); set_turns([]); }} maxLength={50000} rows={12} disabled={busy} placeholder="Paste your notes or an excerpt…" /></label> : <label>Attachment<select value={file} onChange={event => { set_file(event.target.value); set_turns([]); }} disabled={busy}><option value="">Choose a file</option>{files.map(item => <option key={item.path} value={item.path}>{item.label}</option>)}</select><small>{source_error || (!files.length ? 'Add a file to a planner task in Sources first.' : '')}</small></label>}
      <p className="notes-hint">Answers are generated from your material and may still contain mistakes.</p></section>
    <section className="companion-main">{turns.length ? turns.map((turn, i) => <article key={i}><small>Your question</small><h2>{turn.question}</h2><p>{turn.result.answer}</p>{turn.result.flashcards.length > 0 && <div className="companion-cards"><h3>Suggested flashcards</h3>{turn.result.flashcards.map((card, j) => <div key={j}><b>{card.q}</b><p>{card.a}</p><button type="button" onClick={() => void save(i, j)} disabled={busy || turn.saved.includes(j) || !card.q.trim() || !card.a.trim()}>{turn.saved.includes(j) ? 'Saved ✓' : 'Save card'}</button></div>)}</div>}</article>) : <p className="notes-hint">Choose material and ask your first question.</p>}
      {busy && <p className="working" role="status"><i /> Working…</p>}{error && <p className="error" role="alert">{error}</p>}
      <form onSubmit={ask}><label htmlFor="companion-question" className="sr-only">Question about your material</label><textarea id="companion-question" value={question} onChange={event => set_question(event.target.value)} maxLength={10000} rows={4} disabled={busy} placeholder="Ask about your material…" /><button type="submit" disabled={busy || !question.trim() || (mode === 'text' ? !source.trim() : !file)}>Ask companion</button></form></section></div>
  </div>;
}
