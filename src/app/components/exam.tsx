'use client';

import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';

const definition_schema = z.array(z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), name: z.string(), sections: z.array(z.object({ title: z.string(), durationSec: z.number().int().min(0), gen: z.object({ count: z.number().int().min(1) }) })).min(1) }));
const item_schema = z.object({ id: z.number().int(), question: z.string().max(500), options: z.array(z.string().max(200)).length(4), correct: z.number().int().min(1).max(4), explanation: z.string().max(1000) });
const exam_schema = z.object({ examId: z.string(), name: z.string(), sections: z.array(z.object({ id: z.string(), title: z.string(), durationSec: z.number().int().min(0), items: z.array(item_schema).min(1).max(50) })).min(1).max(10) }).refine(exam => exam.sections.reduce((sum, section) => sum + section.items.length, 0) <= 100);
type exam = z.infer<typeof exam_schema>;

export default function Exam() {
  const [definitions, set_definitions] = useState<z.infer<typeof definition_schema>>([]), [selected, set_selected] = useState('');
  const [exam, set_exam] = useState<exam | null>(null), [index, set_index] = useState(0), [answers, set_answers] = useState<Record<number, number>>({}), [marked, set_marked] = useState<Record<number, boolean>>({});
  const [deadline, set_deadline] = useState(0), [seconds, set_seconds] = useState(0), [finished, set_finished] = useState(false);
  const [loading, set_loading] = useState(true), [busy, set_busy] = useState(false), [error, set_error] = useState('');
  const socket = useRef<WebSocket | null>(null), mounted = useRef(true);
  useEffect(() => {
    mounted.current = true; const request = new AbortController();
    void fetch('/exams', { cache: 'no-store', signal: request.signal }).then(async res => {
      if (!res.ok) throw new Error('load failed');
      const data = await res.json(), definitions = definition_schema.parse(data.exams);
      if (mounted.current) { set_definitions(definitions); set_selected(definitions[0]?.id || ''); }
    }).catch(() => { if (mounted.current && !request.signal.aborted) set_error('Could not load exams.'); }).finally(() => { if (mounted.current) set_loading(false); });
    return () => { mounted.current = false; request.abort(); socket.current?.close(); };
  }, []);
  useEffect(() => {
    if (!deadline || finished) return;
    const tick = () => { const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000)); set_seconds(remaining); if (!remaining) set_finished(true); };
    tick(); const timer = setInterval(tick, 1000); return () => clearInterval(timer);
  }, [deadline, finished]);
  const generate = async () => {
    if (!selected || busy) return;
    set_busy(true); set_error('');
    try {
      const res = await fetch('/exam', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ examId: selected }) });
      if (!res.ok) throw new Error('Could not start the exam.');
      const data = await res.json(), id = z.uuid().parse(data.runId);
      if (data.stream !== `/ws/exams?runId=${id}`) throw new Error('Invalid exam stream.');
      if (!mounted.current) return;
      const url = new URL(data.stream, window.location.href); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(url); socket.current = ws;
      const chunks: string[] = []; let total = 0, size = 0, received = false, failed = false;
      ws.onmessage = event => {
        try {
          const value = JSON.parse(event.data);
          if (value.type === 'exam.chunk') {
            if (value.id !== id || value.encoding !== 'plain' || !Number.isInteger(value.total) || value.total < 1 || value.total > 8 || value.idx !== chunks.length || (total && total !== value.total) || typeof value.data !== 'string' || value.data.length > 131072) throw new Error('invalid chunk');
            total = value.total; size += value.data.length; if (size > 1048576) throw new Error('exam too large'); chunks.push(value.data);
          }
          if (value.type === 'exam.done') {
            if (value.id !== id || !total || value.total !== total || chunks.length !== total) throw new Error('missing chunks');
            const parsed = JSON.parse(chunks.join('')), next = exam_schema.parse(parsed.payload);
            if (parsed.examId !== selected || next.examId !== selected) throw new Error('wrong exam');
            const duration = next.sections.every(part => part.durationSec > 0) ? next.sections.reduce((sum, part) => sum + part.durationSec, 0) : 0;
            received = true; set_exam(next); set_answers({}); set_marked({}); set_index(0); set_finished(false); set_deadline(duration ? Date.now() + duration * 1000 : 0); set_seconds(duration);
          }
          if (value.type === 'error') { failed = true; set_error('Could not generate the exam. Check your model settings.'); }
        } catch { failed = true; set_error('Could not read the generated exam.'); ws.close(); }
      };
      ws.onerror = () => { failed = true; if (mounted.current) set_error('The exam connection was interrupted.'); };
      ws.onclose = () => { if (!mounted.current) return; if (!received && !failed) set_error('The connection closed before the exam was ready.'); set_busy(false); socket.current = null; };
    } catch (err) { if (mounted.current) { set_busy(false); set_error(err instanceof Error ? err.message : 'Could not start the exam.'); } }
  };
  const questions = exam?.sections.flatMap(section => section.items.map(item => ({ ...item, section: section.title }))) || [];
  const current = questions[index], answered = Object.keys(answers).length, score = questions.filter((item, i) => answers[i] === item.correct - 1).length;
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return <div className="study-page"><div className="study-heading"><div><p>Study tools</p><h1>ExamLab</h1><span>Practice under a timer and review your answers. Your attempt lasts while this page stays open.</span></div></div>
    <div className="exam-start"><label>Choose an exam<select value={selected} onChange={event => set_selected(event.target.value)} disabled={busy || loading || (!!exam && !finished)}><option value="">Choose an exam</option>{definitions.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><button type="button" onClick={() => void generate()} disabled={!selected || busy || (!!exam && !finished)}>{busy ? 'Generating…' : exam ? 'Generate another' : 'Generate exam'}</button></div>
    {!loading && !definitions.length && <p className="notes-hint">No exam definitions are available.</p>}{busy && <p className="working" role="status"><i /> Creating your exam…</p>}{error && <p className="error" role="alert">{error}</p>}
    {exam && (finished ? <section className="quiz-result"><h2>{exam.name} · Review</h2><p className="quiz-score">{score} / {questions.length}</p><p>{answered} answered · {questions.length - answered} unanswered</p>{questions.map((item, i) => <div className="quiz-review" key={i}><b>{answers[i] === item.correct - 1 ? '✓' : '○'} &nbsp; {item.question}</b><p>Your answer: {answers[i] === undefined ? 'Unanswered' : item.options[answers[i]]}<br />Correct: {item.options[item.correct - 1]}</p><p>{item.explanation}</p></div>)}</section> : current && <div className="quiz-layout"><section className="quiz-card"><div className="flash-progress"><span>Question {index + 1} of {questions.length} · {current.section}</span><span>{deadline ? time : 'No time limit'}</span></div><div className="quiz-meter"><i style={{ width: `${answered / questions.length * 100}%` }} /></div><h2>{current.question}</h2><div className="quiz-options">{current.options.map((option, i) => <button type="button" className={answers[index] === i ? 'picked' : ''} key={i} onClick={() => set_answers(current => ({ ...current, [index]: i }))}><span>{String.fromCharCode(65 + i)}</span>{option}</button>)}</div><div className="quiz-controls"><button type="button" onClick={() => set_marked(current => ({ ...current, [index]: !current[index] }))}>{marked[index] ? 'Unmark' : 'Mark for review'}</button><button type="button" onClick={() => set_answers(current => { const next = { ...current }; delete next[index]; return next; })}>Clear</button><button type="button" onClick={() => set_index(index - 1)} disabled={!index}>Previous</button><span /><button type="button" className="primary" onClick={() => index === questions.length - 1 ? set_finished(true) : set_index(index + 1)}>{index === questions.length - 1 ? 'Submit exam' : 'Next →'}</button></div></section><aside className="quiz-navigator"><b>Exam navigator</b><div>{questions.map((item, i) => <button type="button" key={i} className={i === index ? 'active' : answers[i] !== undefined ? 'answered' : ''} onClick={() => set_index(i)} aria-label={`Question ${i + 1}${marked[i] ? ', marked for review' : ''}`}>{i + 1}{marked[i] ? '·' : ''}</button>)}</div><p>{answered} answered · {Object.values(marked).filter(Boolean).length} marked</p><button type="button" className="finish" onClick={() => set_finished(true)}>Submit exam</button><p>Answers are shown after submission.</p></aside></div>)}
  </div>;
}
