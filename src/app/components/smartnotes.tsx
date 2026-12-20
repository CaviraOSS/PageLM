'use client';

import { useEffect, useRef, useState } from 'react';

type task = { id: string; title: string; files?: { id: string; originalName: string }[] };

export default function Smartnotes() {
  const [mode, set_mode] = useState<'topic' | 'notes' | 'attachment'>('topic');
  const [topic, set_topic] = useState(''), [notes, set_notes] = useState(''), [attachment, set_attachment] = useState('');
  const [tasks, set_tasks] = useState<task[]>([]), [file, set_file] = useState(''), [status, set_status] = useState('');
  const [busy, set_busy] = useState(false), [error, set_error] = useState(''), [source_error, set_source_error] = useState('');
  const socket = useRef<WebSocket | null>(null), mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    void fetch('/tasks', { cache: 'no-store', signal: controller.signal }).then(async res => {
      if (!res.ok) throw new Error('load failed');
      const data = await res.json(); if (mounted.current) set_tasks(data.tasks);
    }).catch(() => { if (mounted.current && !controller.signal.aborted) set_source_error('Could not load planner attachments.'); });
    return () => { mounted.current = false; controller.abort(); socket.current?.close(); };
  }, []);
  const generate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (busy) return;
    const input = mode === 'topic' ? { topic: topic.trim() } : mode === 'notes' ? { notes: notes.trim() } : { filePath: attachment };
    if (!Object.values(input)[0]) return;
    set_busy(true); set_error(''); set_file(''); set_status('Creating your notes…');
    try {
      const session = await fetch('/chats', { cache: 'no-store' });
      if (!session.ok) throw new Error('Could not start a session.');
      const res = await fetch('/smartnotes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
      if (!res.ok) throw new Error(res.status === 409 ? 'Generated-file storage is full. Delete saved files in the workspace or contact the administrator.' : 'Could not start note generation. Try again.');
      const job = await res.json();
      if (!mounted.current) return;
      const url = new URL(job.stream, window.location.href); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(url); socket.current = ws;
      let received = false, failed = false;
      ws.onmessage = event => {
        try {
          const value = JSON.parse(event.data);
          if (value.type === 'file') {
            if (typeof value.file !== 'string' || value.file !== `/storage/smartnotes/${job.noteId}.pdf`) throw new Error('invalid file');
            received = true; set_file(value.file); set_status('Your notes are ready.');
          }
          if (value.type === 'error') { failed = true; set_error(value.error === 'storage full' ? 'Generated-file storage is full. Delete saved files in the workspace or contact the administrator.' : value.error === 'unsupported characters' ? 'The PDF font cannot display some characters in these notes. Try another source or language.' : 'Could not generate notes. Check your source and model settings.'); set_status(''); }
        } catch { failed = true; set_error('Could not read the notes response.'); set_status(''); }
      };
      ws.onerror = () => { failed = true; if (mounted.current) { set_error('The connection was interrupted. Try again.'); set_status(''); } };
      ws.onclose = () => { if (!mounted.current) return; if (!received && !failed) { set_error('The connection closed before your notes were ready.'); set_status(''); } set_busy(false); socket.current = null; };
    } catch (err) { if (mounted.current) { set_busy(false); set_status(''); set_error(err instanceof Error ? err.message : 'Could not start note generation.'); } }
  };
  const available = tasks.flatMap(task => (task.files || []).map(file => ({ path: `/tasks/${task.id}/files/${file.id}`, label: `${task.title} · ${file.originalName}` })));
  const ready = mode === 'topic' ? !!topic.trim() : mode === 'notes' ? !!notes.trim() : !!attachment;
  return <div className="study-page"><div className="study-heading"><div><p>Study tools</p><h1>Smart Notes</h1><span>Turn a topic or study material into structured notes.</span></div></div>
    <div className="notes-layout"><section className="notes-form"><form onSubmit={generate}><label htmlFor="notes-source">Start with</label><select id="notes-source" value={mode} disabled={busy} onChange={event => set_mode(event.target.value === 'notes' ? 'notes' : event.target.value === 'attachment' ? 'attachment' : 'topic')}><option value="topic">A topic</option><option value="notes">My notes</option><option value="attachment">A planner attachment</option></select>
      {mode === 'topic' ? <label>Topic<input value={topic} onChange={event => set_topic(event.target.value)} maxLength={4000} placeholder="e.g. the water cycle" disabled={busy} /></label> : mode === 'notes' ? <label>Your notes<textarea value={notes} onChange={event => set_notes(event.target.value)} maxLength={50000} rows={10} placeholder="Paste the material you want to study…" disabled={busy} /></label> : <label>Planner attachment<select value={attachment} onChange={event => set_attachment(event.target.value)} disabled={busy}><option value="">Choose a file</option>{available.map(item => <option key={item.path} value={item.path}>{item.label}</option>)}</select>{!available.length && <small>{source_error || 'No planner attachments available yet.'}</small>}</label>}
      <p className="notes-hint">The PDF font supports Latin, Greek, Cyrillic and many symbols; other scripts may not be supported.</p><button type="submit" disabled={busy || !ready}>{busy ? 'Generating…' : 'Generate notes'}</button></form></section><aside className="notes-output"><h2>Your notes</h2><p>Generate a PDF with notes, a summary, and recall questions.</p>{status && <p className="working" role="status"><i /> {status}</p>}{error && <p className="error" role="alert">{error}</p>}{file && <a className="notes-download" href={file} download>Download PDF ↓</a>}</aside></div>
  </div>;
}
