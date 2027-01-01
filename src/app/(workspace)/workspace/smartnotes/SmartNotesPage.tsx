'use client';

import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope } from '../../_components/useSourceScope';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent } from 'react';
import { Icon } from '../../_components/Icon';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import NotesStylePicker, { useNotesCatalog, type NotesStyle } from './NotesStylePicker';
import { clearNotesResult, isFileId, notesJob, pdfPath, resumeNotesJob, startNotesJob } from './notes-job';
import { accentHex, appearanceKey, defaultAppearance, defaultGuides, designs, details, guideHint, guideKey, lengths, noteInput, palettes, papers, previewAccent, readAppearance, readGuides, saveSetting, swatches, type Appearance, type Guide } from './notes-settings';

const notesKey = 'pagelm-access-notes';
const modes = [['topic', 'Topic', 'search'], ['notes', 'My notes', 'notes'], ['attachment', 'Attachment', 'file']] as const;
type Mode = typeof modes[number][0];
type Draft = { mode: Mode; topic: string; attachment: string; illustrations: boolean; style: string };
let draft: Draft = { mode: 'topic', topic: '', attachment: '', illustrations: true, style: '' };
const attachmentPath = (taskId: string, fileId: string) => `/tasks/${encodeURIComponent(taskId)}/files/${encodeURIComponent(fileId)}`;

export function prepareNotesAttachment(taskId: string, fileId: string) {
  if (isFileId(taskId) && isFileId(fileId)) draft = { ...draft, mode: 'attachment', attachment: attachmentPath(taskId, fileId) };
}

function readNotes() {
  try {
    const value = JSON.parse(localStorage.getItem(notesKey) || 'null');
    return typeof value === 'string' ? value : '';
  } catch { return ''; }
}

type SavedPdf = { id: string; created: number; size: number };
let savedPdfsOpen = false;
function SavedPdfs({ file, ready }: { file: string; ready: boolean }) {
  const [rows, setRows] = useState<SavedPdf[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(savedPdfsOpen);
  const latest = useRef<AbortController | null>(null);
  const load = useCallback(async (cursor?: string) => {
    latest.current?.abort();
    const controller = new AbortController();
    latest.current = controller;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/smartnotes${cursor ? `?after=${encodeURIComponent(cursor)}` : ''}`, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('load failed');
      const data = await response.json();
      if (!Array.isArray(data.files) || !data.files.every((item: SavedPdf | null) => item && isFileId(item.id) && Number.isFinite(item.created) && Number.isFinite(item.size)) || (data.next != null && typeof data.next !== 'string')) throw new Error('invalid files');
      if (controller.signal.aborted) return;
      const files: SavedPdf[] = data.files;
      setRows(previous => cursor ? [...previous, ...files.filter(item => !previous.some(existing => existing.id === item.id))] : files);
      setNext(data.next || null);
    } catch {
      if (!controller.signal.aborted) setError('Could not load saved files.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (!ready) return;
    void load();
    return () => latest.current?.abort();
  }, [ready, file, load]);

  async function remove(id: string) {
    if (busy || !window.confirm('Delete this saved file?')) return;
    setBusy(true); setError('');
    const path = pdfPath(id);
    try {
      const response = await fetch(path, { method: 'DELETE' });
      if (!response.ok) throw new Error('delete failed');
      if (path === file) clearNotesResult(path);
      else await load();
    } catch {
      setBusy(false);
      setError('Could not delete the file.');
    }
  }

  return (
    <details className="sn-panel sn-saved" open={open} onToggle={event => { savedPdfsOpen = event.currentTarget.open; setOpen(savedPdfsOpen); }}>
      <summary>Saved PDFs ({rows.length}{next ? '+' : ''})</summary>
      {error && <div className="study-row"><p role="alert">{error}</p><button type="button" className="action secondary" onClick={() => void load()} disabled={busy}>Retry</button></div>}
      {busy && <p role="status">Loading saved files…</p>}
      {!busy && !error && !rows.length && <p className="sn-hint">No saved PDFs yet.</p>}
      {rows.map(({ id, created, size }) => (
        <div className="sn-saved-row" key={id}>
          <span><strong>SmartNotes PDF</strong><small>{new Date(created).toLocaleString()} · {Math.max(1, Math.round(size / 1024))} KB</small></span>
          <a className="action secondary" href={pdfPath(id)} download>Download</a>
          <button className="action secondary" type="button" disabled={busy} onClick={() => void remove(id)}>Delete</button>
        </div>
      ))}
      {next && <button type="button" className="action secondary" disabled={busy} onClick={() => void load(next)}>Load more</button>}
    </details>
  );
}

function AppearanceControls({ appearance, disabled, selected, change }: { appearance: Appearance; disabled: boolean; selected?: NotesStyle; change: (patch: Partial<Appearance>) => void }) {
  const accent = previewAccent(appearance, selected?.id ?? '');
  const paper = appearance.surface || (selected?.category === 'Dark' ? 'dark' : selected?.id === 'light-field-guide' ? 'warm' : 'white');
  return (
    <section className="sn-panel sn-appearance" aria-labelledby="notesAppearanceHeading">
      <div><h2 id="notesAppearanceHeading">PDF appearance</h2><p className="sn-hint">Change the paper, design, and accent without changing the workspace.</p></div>
      <div className="sn-appearance-body">
        <fieldset className="sn-appearance-fields" disabled={disabled}>
          <legend className="sr-only">Customize the PDF</legend>
          <label className="sn-field">Paper<select name="notes_paper" value={appearance.surface} onChange={event => change({ surface: event.target.value as Appearance['surface'] })}>
            {papers.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <label className="sn-field">Design<select name="notes_design" value={appearance.design} onChange={event => change({ design: event.target.value as Appearance['design'] })}>
            {designs.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <label className="sn-field">Palette<select name="theme" value={appearance.palette} onChange={event => change({ palette: event.target.value as Appearance['palette'], accent: '' })}>
            {palettes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <div className="sn-accent">
            <span id="notesAccentHeading">Custom accent</span>
            <div className="sn-swatch-row" role="group" aria-labelledby="notesAccentHeading" aria-describedby="notesAccentHint">
              {swatches.map(([name, color]) => <button type="button" className="sn-swatch" key={color} title={name} aria-label={name} aria-pressed={appearance.accent === color} style={{ '--swatch': color } as CSSProperties} onClick={() => change({ accent: color })} />)}
              <label className="sn-color-control"><span className="sr-only">Choose any accent color</span><input type="color" name="notes_accent_color" value={accent} onChange={event => change({ accent: accentHex(event.target.value) })} /></label>
              <button type="button" className="action secondary" aria-pressed={!appearance.accent} onClick={() => change({ accent: '' })}>Auto</button>
            </div>
            <p id="notesAccentHint" className="sn-hint">Auto uses the palette. Picking a palette clears your custom color.</p>
          </div>
        </fieldset>
        <div className="sn-appearance-visual">
          <small>Appearance preview</small>
          <div className="sn-appearance-sample" data-paper={paper} data-design={appearance.design || 'base'} style={{ '--sample-accent': accent } as CSSProperties} aria-hidden="true">
            <span className="sn-sample-kicker">SmartNotes</span><strong>Study guide</strong><div className="sn-sample-art" /><span className="sn-sample-card"><i /><span>Key idea<small>A short example</small></span></span>
          </div>
        </div>
      </div>
    </section>
  );
}

type Task = { id: string; title: string; files?: { id: string; originalName: string }[] };
type Attachment = { path: string; label: string };

export default function SmartNotesPage() {
  const { ready, navigate, toast } = useWorkspace();
  const { scope, picker } = useSourceScope();
  const job = useSyncExternalStore(notesJob.subscribe, notesJob.getSnapshot, notesJob.getServerSnapshot);
  const [input, setInput] = useState(draft);
  const [notes, setNotes] = useState('');
  const [appearance, setAppearance] = useState(defaultAppearance);
  const [guides, setGuides] = useState(defaultGuides);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachmentStatus, setAttachmentStatus] = useState('Loading planner attachments…');
  const [attachmentRetry, setAttachmentRetry] = useState(0);
  const catalog = useNotesCatalog(ready, input.style);
  const guideKind = input.mode === 'topic' ? 'topic' : 'source';
  const guide = guides[guideKind];
  const disabled = !ready || job.busy;
  const exportRef = useRef<HTMLAnchorElement>(null);

  function changeInput(patch: Partial<Draft>) {
    draft = { ...draft, ...patch };
    setInput(draft);
  }

  useEffect(() => {
    setAppearance(readAppearance());
    setGuides(readGuides());
    setNotes(readNotes());
    const topic = new URLSearchParams(location.search).get('topic')?.trim().slice(0, 4000);
    if (topic) draft = { ...draft, mode: 'topic', topic };
    setInput(draft);
  }, []);

  useEffect(() => {
    if (ready) resumeNotesJob();
  }, [ready]);

  useEffect(() => {
    if (!ready || input.mode !== 'attachment') return;
    const controller = new AbortController();
    setAttachmentStatus('Loading planner attachments…');
    void fetch('/tasks', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('attachments failed');
      const { tasks }: { tasks: Task[] } = await response.json();
      if (!Array.isArray(tasks)) throw new Error('invalid attachments');
      if (controller.signal.aborted) return;
      const next = tasks.flatMap(task => (Array.isArray(task?.files) ? task.files : [])
        .filter(file => isFileId(task.id) && isFileId(file?.id) && typeof file.originalName === 'string')
        .map(file => ({ path: attachmentPath(task.id, file.id), label: `${task.title} · ${file.originalName}` })));
      setAttachments(next);
      setAttachmentStatus(next.length ? '' : 'Add a source to a planner task first.');
    }).catch(() => {
      if (!controller.signal.aborted) setAttachmentStatus('Could not load planner attachments.');
    });
    return () => controller.abort();
  }, [ready, input.mode, attachmentRetry]);

  function changeGuide(patch: Partial<Guide>) {
    const next = { ...guides, [guideKind]: { ...guide, ...patch } };
    setGuides(next); saveSetting(guideKey, next);
  }

  function changeAppearance(patch: Partial<Appearance>) {
    const next = { ...appearance, ...patch };
    setAppearance(next); saveSetting(appearanceKey, next);
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const source = input.mode === 'topic' ? { topic: input.topic.trim() } : input.mode === 'notes'
      ? { notes: notes.trim() } : { filePath: attachments.some(item => item.path === input.attachment) ? input.attachment : '' };
    if (!Object.values(source)[0]) { toast('Choose material for your notes first.'); return; }
    void startNotesJob({ ...noteInput(source, appearance, input.illustrations, guide, catalog.selected?.id ?? ''), scope });
  }

  function exportText() {
    const url = URL.createObjectURL(new Blob([notes], { type: 'text/plain;charset=utf-8' }));
    if (exportRef.current) { exportRef.current.href = url; exportRef.current.click(); }
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const editor = (
    <label className="sn-field sn-editor" key="notes-editor">Notes editor
      <textarea id="notesEditor" value={notes} aria-label="Edit your notes" maxLength={50000} placeholder="Write or paste your notes…" disabled={input.mode === 'notes' && job.busy}
        onChange={event => { setNotes(event.target.value); saveSetting(notesKey, event.target.value); }} />
    </label>
  );

  return (
    <div className="study-scroll">
      <section className="study-page smartnotes-shell" aria-labelledby="smartnotesTitle">
        <button type="button" className="study-back" onClick={() => navigate('learn')}><Icon name="left" size={16} /> Back to chat</button>
        <header className="study-head">
          <div><span className="study-kicker">Study tools</span><h1 id="smartnotesTitle">SmartNotes</h1><p>Turn a topic, your notes, or a planner attachment into a study guide.</p></div>
          <button type="button" className="action secondary" onClick={exportText}><Icon name="download" size={17} /> Export text</button>
          <a ref={exportRef} download="pagelm-notes.txt" hidden />
        </header>
        <form className="sn-form" onSubmit={generate}>
          <section className="sn-panel" aria-labelledby="notesSourceHeading">
            <h2 id="notesSourceHeading">Source material</h2>
            <SourcePicker compact {...picker} disabled={disabled} />
            <fieldset disabled={disabled}>
              <legend className="sr-only">Start with</legend>
              <div className="sn-segment">
                {modes.map(([id, name, icon]) => (
                  <label key={id}><input className="sr-only" type="radio" name="mode" value={id} checked={input.mode === id} onChange={() => changeInput({ mode: id })} /><span><Icon name={icon} size={16} /> {name}</span></label>
                ))}
              </div>
            </fieldset>
            {input.mode === 'topic' && <label className="sn-field">Topic<input name="topic" type="text" maxLength={4000} value={input.topic} placeholder="e.g. The water cycle" disabled={disabled} onChange={event => changeInput({ topic: event.target.value })} /></label>}
            {input.mode === 'notes' && editor}
            {input.mode === 'attachment' && (
              <>
                <label className="sn-field">Planner attachment
                  <select name="attachment" disabled={disabled} value={attachments.some(item => item.path === input.attachment) ? input.attachment : ''} onChange={event => changeInput({ attachment: event.target.value })}>
                    <option value="">Choose a file</option>
                    {attachments.map(({ path, label }) => <option key={path} value={path}>{label}</option>)}
                  </select>
                </label>
                {attachmentStatus && <p className="sn-hint" role="status">{attachmentStatus}</p>}
                {attachmentStatus.startsWith('Could not') && <button type="button" className="action secondary" onClick={() => setAttachmentRetry(value => value + 1)}>Retry attachments</button>}
              </>
            )}
            <fieldset className="sn-guide" disabled={disabled}>
              <legend className="sr-only">Guide length and detail</legend>
              <div className="sn-guide-fields">
                <label className="sn-field">Length<select name="notes_length" value={guide.length} aria-describedby="notesGuideHint" onChange={event => changeGuide({ length: event.target.value as Guide['length'] })}>
                  {guideKind === 'source' && <option value="">Match source</option>}
                  {lengths.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select></label>
                <label className="sn-field">Detail<select name="notes_detail" value={guide.detail} disabled={!guide.length} aria-describedby="notesGuideHint" onChange={event => changeGuide({ detail: event.target.value as Guide['detail'] })}>
                  {details.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select></label>
              </div>
              <p className="sn-hint" id="notesGuideHint" aria-live="polite">{guideHint(guide)}</p>
            </fieldset>
            <label className="sn-check"><input type="checkbox" name="illustrations" checked={input.illustrations} disabled={disabled} onChange={event => changeInput({ illustrations: event.target.checked })} />
              {guide.length && guide.detail === 'in-depth' ? 'Generate cover and chapter art' : 'Generate cover art'}
            </label>
          </section>
          <NotesStylePicker model={catalog} disabled={disabled} onSelect={style => changeInput({ style })} />
          <AppearanceControls appearance={appearance} disabled={disabled} selected={catalog.selected} change={changeAppearance} />
          <div className="sn-actions">
            <small>The PDF font supports Latin, Greek, Cyrillic and many symbols. Other scripts may not render.</small>
            <button className="action primary" type="submit" disabled={disabled}>{job.busy ? 'Generating…' : 'Generate PDF'}</button>
          </div>
          {job.error && <div className="notes-result is-error"><p role="alert">{job.error}</p></div>}
          {job.status && <div className="notes-result"><p role="status">{job.status}</p>{job.file && <a className="action primary" href={job.file} download><Icon name="download" size={17} /> Download PDF</a>}</div>}
        </form>
        {input.mode !== 'notes' && <section className="sn-panel">{editor}</section>}
        <SavedPdfs file={job.file} ready={ready} />
      </section>
    </div>
  );
}
