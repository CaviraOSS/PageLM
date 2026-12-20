'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';

const tasks_schema = z.array(z.object({ id: z.uuid(), title: z.string(), files: z.array(z.object({ id: z.uuid(), originalName: z.string(), size: z.number() })).optional() }));
type task = z.infer<typeof tasks_schema>[number];
const types: Record<string, string> = { txt: 'text/plain', md: 'text/markdown', pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };

export default function Sources() {
  const [tasks, set_tasks] = useState<task[]>([]), [task_id, set_task_id] = useState(''), [query, set_query] = useState('');
  const [busy, set_busy] = useState(false), [loading, set_loading] = useState(true), [error, set_error] = useState('');
  const load = async (signal?: AbortSignal) => {
    const res = await fetch('/tasks', { cache: 'no-store', signal });
    if (!res.ok) throw new Error('Could not load sources.');
    const data = await res.json(), tasks = tasks_schema.parse(data.tasks);
    if (!signal?.aborted) set_tasks(tasks);
  };
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).catch(() => { if (!controller.signal.aborted) set_error('Could not load sources.'); }).finally(() => { if (!controller.signal.aborted) set_loading(false); });
    return () => controller.abort();
  }, []);
  const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files || []); event.target.value = '';
    if (!selected.length || !task_id || busy) return;
    const files: File[] = [];
    for (const file of selected) {
      const mime = types[file.name.split('.').pop()?.toLowerCase() || ''];
      if (!mime || !file.size || file.size > 1048576) { set_error('Choose non-empty PDF, DOCX, TXT or Markdown files up to 1 MB each.'); return; }
      files.push(file.type === mime ? file : new File([file], file.name, { type: mime, lastModified: file.lastModified }));
    }
    if (files.length > 4) { set_error('Choose up to four files at a time.'); return; }
    set_busy(true); set_error('');
    try {
      const form = new FormData(); for (const file of files) form.append('files', file);
      const res = await fetch(`/tasks/${task_id}/files`, { method: 'POST', body: form });
      if (!res.ok) {
        const data = res.status === 409 ? await res.json().catch(() => ({})) : {};
        throw new Error(data.error === 'source storage full' ? 'Source storage is full. Remove a source and try again.' : res.status === 409 ? 'A task can hold up to eight files.' : 'Could not upload sources.');
      }
      await load();
    } catch (err) { set_error(err instanceof Error ? err.message : 'Could not upload sources.'); }
    finally { set_busy(false); }
  };
  const remove = async (task_id: string, file_id: string) => {
    set_busy(true); set_error('');
    try {
      const res = await fetch(`/tasks/${task_id}/files/${file_id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not remove the source.');
      await load();
    } catch (err) { set_error(err instanceof Error ? err.message : 'Could not remove the source.'); }
    finally { set_busy(false); }
  };
  const files = tasks.flatMap(task => (task.files || []).map(file => ({ ...file, task_id: task.id, task: task.title })));
  const filtered = files.filter(file => `${file.originalName} ${file.task}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="study-page"><div className="study-heading"><div><p>Library</p><h1>Sources</h1><span>Keep study materials with your planner tasks.</span></div><span className="card-count">{files.length} files</span></div>
    <section className="source-upload"><label>Attach to a task<select value={task_id} onChange={event => set_task_id(event.target.value)} disabled={busy || loading}><option value="">Choose a task</option>{tasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}</select></label><label className={`source-picker ${!task_id || busy ? 'disabled' : ''}`}>＋ Choose files<input type="file" accept=".pdf,.docx,.txt,.md" multiple onChange={upload} disabled={!task_id || busy} className="sr-only" /></label><p>PDF, DOCX, TXT or Markdown · up to 1 MB each, eight per task. {tasks.length === 0 && !loading ? 'Create a task in Planner first.' : 'These files are available in Smart Notes.'}</p></section>
    {error && <p className="error" role="alert">{error}</p>}{busy && <p className="working" role="status"><i /> Updating sources…</p>}
    <section className="source-list"><div className="source-list-head"><h2>Your sources</h2><label><span className="sr-only">Search sources</span><input value={query} onChange={event => set_query(event.target.value)} placeholder="Search sources…" /></label></div>{loading ? <p role="status">Loading sources…</p> : !filtered.length ? <p className="notes-hint">{files.length ? 'No sources match your search.' : 'No sources yet.'}</p> : filtered.map(file => <div className="source-row" key={file.id}><div><a href={`/tasks/${file.task_id}/files/${file.id}`}>{file.originalName}</a><small>{file.task} · {Math.max(1, Math.ceil(file.size / 1024))} KB</small></div><button type="button" disabled={busy} onClick={() => void remove(file.task_id, file.id)} aria-label={`Remove ${file.originalName}`}>Remove</button></div>)}</section>
  </div>;
}
