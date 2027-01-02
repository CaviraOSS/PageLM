'use client';

import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope } from '../../_components/useSourceScope';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent } from 'react';
import { Icon } from '../../_components/Icon';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import {
  STUDY_FORMATS,
  createStarterDocument,
  parseMarkdownOrTextToDocument,
  serializeDocumentToPlainNotes,
  smartnotes_document_schema,
  type SmartNotesDocument,
  type StudyFormat,
  type TemplatePresetSettings,
} from '../../../../modules/study/smartnotes-blocks.ts';
import NotesStylePicker, { useNotesCatalog, type NotesStyle } from './NotesStylePicker';
import SmartNotesBlockEditor from './SmartNotesBlockEditor';
import SourceUpdatesButton from './SourceUpdatesModal';
import { clearNotesResult, isFileId, notesJob, pdfPath, resumeNotesJob, startNotesJob } from './notes-job';
import { accentHex, appearanceKey, defaultAppearance, defaultGuides, designs, details, guideHint, guideKey, lengths, noteInput, palettes, papers, previewAccent, readAppearance, readGuides, saveSetting, swatches, type Appearance, type Guide } from './notes-settings';
import { sn } from './styles';
import { AiButton } from '@/components/pagelm/ai-button';
import WorkspaceDrawer from '../../_components/WorkspaceDrawer';
import { MotionConfig } from 'motion/react';
import { GenStatus } from '../_studio/gen-status';
import './smartnotes-v2.css';
import './smartnotes-fleck.css';
import './smartnotes-workbench.css';

const notesKey = 'pagelm-access-notes';
const blockDocKey = 'pagelm.smartnotes.blockdoc.v1';
const modes = [['topic', 'Topic', 'search'], ['notes', 'My notes', 'notes'], ['attachment', 'Attachment', 'file']] as const;
type Mode = typeof modes[number][0];
type Draft = { mode: Mode; topic: string; attachment: string; illustrations: boolean; style: string; studyFormat: StudyFormat };
let draft: Draft = { mode: 'topic', topic: '', attachment: '', illustrations: true, style: '', studyFormat: 'standard' };
const attachmentPath = (taskId: string, fileId: string) => '/tasks/' + encodeURIComponent(taskId) + '/files/' + encodeURIComponent(fileId);

export function prepareNotesAttachment(taskId: string, fileId: string) {
  if (isFileId(taskId) && isFileId(fileId)) draft = { ...draft, mode: 'attachment', attachment: attachmentPath(taskId, fileId) };
}

function readNotes() {
  try {
    const value = JSON.parse(localStorage.getItem(notesKey) || 'null');
    return typeof value === 'string' ? value : '';
  } catch { return ''; }
}

function readBlockDoc(): SmartNotesDocument {
  try {
    const parsed = smartnotes_document_schema.safeParse(JSON.parse(localStorage.getItem(blockDocKey) || 'null'));
    if (parsed.success) return parsed.data;
  } catch {}
  return createStarterDocument('standard');
}

function noteExportPath(id: string, ext: 'md' | 'html' | 'docx' | 'json') {
  return '/storage/smartnotes/' + id + '.' + ext;
}

type SavedPdf = { id: string; created: number; size: number; title?: string; studyFormat?: StudyFormat; hasDocument?: boolean };
let savedPdfsOpen = false;
function SavedPdfs({
  file,
  ready,
  onOpenInEditor,
}: {
  file: string;
  ready: boolean;
  onOpenInEditor: (id: string) => void;
}) {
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
      const response = await fetch('/smartnotes' + (cursor ? '?after=' + encodeURIComponent(cursor) : ''), { cache: 'no-store', signal: controller.signal });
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
      {rows.map(({ id, created, size, title, studyFormat, hasDocument }) => (
        <div className="sn-saved-row" key={id}>
          <span>
            <strong>{title || 'SmartNotes PDF'}</strong>
            <small>
              {new Date(created).toLocaleString()} · {Math.max(1, Math.round(size / 1024))} KB
              {studyFormat && studyFormat !== 'standard' ? ' · ' + (STUDY_FORMATS.find(f => f.id === studyFormat)?.shortLabel ?? studyFormat) : ''}
            </small>
          </span>
          {hasDocument && (
            <button className="action secondary" type="button" disabled={busy} onClick={() => onOpenInEditor(id)}>
              <Icon name="edit" size={14} /> Edit
            </button>
          )}
          <a className="action secondary" href={pdfPath(id)} download>Download</a>
          {hasDocument && (
            <>
              <a className="action secondary" href={noteExportPath(id, 'md')} download>MD</a>
              <a className="action secondary" href={noteExportPath(id, 'html')} download>HTML</a>
              <a className="action secondary" href={noteExportPath(id, 'docx')} download>DOCX</a>
            </>
          )}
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
  const { ready, navigate, toast, prefs, lite } = useWorkspace();
  const { scope, picker } = useSourceScope();
  const job = useSyncExternalStore(notesJob.subscribe, notesJob.getSnapshot, notesJob.getServerSnapshot);
  const [input, setInput] = useState(draft);
  const [notes, setNotes] = useState('');
  const [blockDoc, setBlockDoc] = useState<SmartNotesDocument>(() => createStarterDocument('standard'));
  const [appearance, setAppearance] = useState(defaultAppearance);
  const [guides, setGuides] = useState(defaultGuides);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachmentStatus, setAttachmentStatus] = useState('Loading planner attachments…');
  const [attachmentRetry, setAttachmentRetry] = useState(0);
  const [generationOpen, setGenerationOpen] = useState(false);
  const catalog = useNotesCatalog(ready, input.style);
  const guideKind = input.mode === 'topic' ? 'topic' : 'source';
  const guide = guides[guideKind];
  const disabled = !ready || job.busy;
  const exportRef = useRef<HTMLAnchorElement>(null);
  const lastLoadedJobFile = useRef<string>('');

  function changeInput(patch: Partial<Draft>) {
    draft = { ...draft, ...patch };
    setInput(draft);
  }

  const updateBlockDoc = useCallback((next: SmartNotesDocument) => {
    setBlockDoc(next);
    saveSetting(blockDocKey, next);
    if (next.studyFormat !== draft.studyFormat) {
      draft = { ...draft, studyFormat: next.studyFormat };
      setInput(draft);
    }
  }, []);

  const loadSavedDocumentIntoEditor = useCallback(async (id: string, announce = true) => {
    try {
      const response = await fetch(noteExportPath(id, 'json'), { cache: 'no-store' });
      if (!response.ok) throw new Error('not found');
      const data = await response.json();
      const parsed = smartnotes_document_schema.safeParse(data?.document);
      if (!parsed.success) throw new Error('invalid document');
      updateBlockDoc(parsed.data);
      if (announce) toast('Loaded "' + parsed.data.title + '" into the Block Editor.');
    } catch {
      if (announce) toast('Structured blocks are only available for newly generated SmartNotes.');
    }
  }, [toast, updateBlockDoc]);

  useEffect(() => {
    setAppearance(readAppearance());
    setGuides(readGuides());
    setNotes(readNotes());
    const savedDoc = readBlockDoc();
    setBlockDoc(savedDoc);
    const topic = new URLSearchParams(location.search).get('topic')?.trim().slice(0, 4000);
    draft = { ...draft, studyFormat: savedDoc.studyFormat, ...(topic ? { mode: 'topic', topic } : {}) };
    setInput(draft);
  }, []);

  useEffect(() => {
    if (ready) resumeNotesJob();
  }, [ready]);

  // Automatically hydrate the Block Editor & Interactive Web Notes View when a generation job completes
  useEffect(() => {
    if (!ready || !job.file || job.file === lastLoadedJobFile.current) return;
    const match = job.file.match(/^\/storage\/smartnotes\/([a-f0-9-]{36})\.pdf$/i);
    if (!match) return;
    lastLoadedJobFile.current = job.file;
    void loadSavedDocumentIntoEditor(match[1], false);
  }, [ready, job.file, loadSavedDocumentIntoEditor]);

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
        .map(file => ({ path: attachmentPath(task.id, file.id), label: task.title + ' · ' + file.originalName })));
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

  function changeStudyFormat(fmt: StudyFormat) {
    changeInput({ studyFormat: fmt });
    updateBlockDoc({ ...blockDoc, studyFormat: fmt, updatedAt: Date.now() });
  }

  function handleApplyTemplatePresets(preset: TemplatePresetSettings) {
    if (preset.style) changeInput({ style: preset.style });
    const appPatch: Partial<Appearance> = {};
    if (preset.palette && palettes.some(([id]) => id === preset.palette)) appPatch.palette = preset.palette as Appearance['palette'];
    if (preset.surface !== undefined && papers.some(([id]) => id === preset.surface)) appPatch.surface = preset.surface as Appearance['surface'];
    if (preset.design !== undefined && designs.some(([id]) => id === preset.design)) appPatch.design = preset.design as Appearance['design'];
    if (preset.accent !== undefined) appPatch.accent = accentHex(preset.accent);
    if (Object.keys(appPatch).length) changeAppearance(appPatch);
    if (preset.guideLength && lengths.some(([id]) => id === preset.guideLength)) {
      changeGuide({
        length: preset.guideLength as Guide['length'],
        ...(preset.guideDetail && details.some(([id]) => id === preset.guideDetail)
          ? { detail: preset.guideDetail as Guide['detail'] }
          : {}),
      });
    }
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const source = input.mode === 'topic' ? { topic: input.topic.trim() } : input.mode === 'notes'
      ? { notes: (notes.trim() || serializeDocumentToPlainNotes(blockDoc)).trim() } : { filePath: attachments.some(item => item.path === input.attachment) ? input.attachment : '' };
    if (!Object.values(source)[0]) { toast('Choose material for your notes first.'); return; }
    void startNotesJob({
      ...noteInput(source, appearance, input.illustrations, guide, catalog.selected?.id ?? '', input.studyFormat),
      scope,
    });
  }

  function exportText() {
    const textPayload = notes.trim() || serializeDocumentToPlainNotes(blockDoc);
    const url = URL.createObjectURL(new Blob([textPayload], { type: 'text/plain;charset=utf-8' }));
    if (exportRef.current) { exportRef.current.href = url; exportRef.current.click(); }
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function syncBlocksToPlainNotes() {
    const serialized = serializeDocumentToPlainNotes(blockDoc);
    setNotes(serialized);
    saveSetting(notesKey, serialized);
    toast('Copied structured blocks into My notes input.');
  }

  function importPlainNotesToBlocks() {
    if (!notes.trim()) return;
    const imported = parseMarkdownOrTextToDocument(notes, blockDoc.title || 'My Study Notes', input.studyFormat);
    updateBlockDoc({ ...imported, id: blockDoc.id });
    toast('Converted plain notes into structured blocks.');
  }

  const completedNoteId = job.file.match(/^\/storage\/smartnotes\/([a-f0-9-]{36})\.pdf$/i)?.[1] ?? '';

  const editor = (
    <div style={{ display: 'grid', gap: '8px' }} key="notes-editor">
      <div className={sn.rowBetween}>
        <label htmlFor="notesEditor" style={{ color: '#dedee4', fontSize: '.83rem', fontWeight: 550 }}>
          Raw source notes
        </label>
        <div className={sn.rowWrap}>
          <button type="button" className={sn.pillBtn} onClick={syncBlocksToPlainNotes}>
            Load from Block Studio
          </button>
          {notes.trim().length > 0 && (
            <button type="button" className={sn.pillBtn} onClick={importPlainNotesToBlocks}>
              Send to Block Studio
            </button>
          )}
        </div>
      </div>
      <div className="sn-field sn-editor">
        <textarea id="notesEditor" value={notes} aria-label="Edit your notes" maxLength={50000} placeholder="Write or paste your notes (Markdown, $LaTeX$, tables, and lists supported)…" disabled={input.mode === 'notes' && job.busy}
          onChange={event => { setNotes(event.target.value); saveSetting(notesKey, event.target.value); }} />
      </div>
    </div>
  );

  return (
    <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
    <div className="sn-fleck-page sn-workbench pagelm-ui">
      <section className="smartnotes-shell sn-workbench-inner" aria-labelledby="smartnotesTitle">
        <header className="sn-workbench-head">
          <h1 id="smartnotesTitle">SmartNotes</h1>
          <div className="sn-row-wrap">
              <SourceUpdatesButton doc={blockDoc} onApplied={updateBlockDoc} />
              <button type="button" className={sn.pillBtn} onClick={exportText}><Icon name="download" size={15} /> Export text</button>
              <button type="button" className={`${sn.pillBtn} sn-workbench-generate`} aria-haspopup="dialog" aria-expanded={generationOpen} onClick={() => setGenerationOpen(true)}>
                <Icon name="notes" size={15} /> {job.busy ? 'Generating…' : job.file ? 'Generator & saved PDF' : 'Generate study guide'}
              </button>
              <a ref={exportRef} download="pagelm-notes.txt" hidden />
          </div>
        </header>

        {/* Interactive Block-Based Notes Editor, Live TOC, Specialized Formats & Multi-Format Exports */}
        <SmartNotesBlockEditor
          doc={blockDoc}
          onChangeDoc={updateBlockDoc}
          appearance={appearance}
          selectedStyleId={catalog.selected?.id ?? ''}
          guide={guide}
          onApplyPresetSettings={handleApplyTemplatePresets}
          onImportPlainNotes={importPlainNotesToBlocks}
          hasPlainNotes={notes.trim().length > 0}
          scope={scope}
          toast={toast}
          onOpenFlashcards={() => navigate('flashcards')}
        />

        <WorkspaceDrawer scope="sn-fleck-page sn-workbench" open={generationOpen} onOpenChange={setGenerationOpen} ariaLabel="Study guide generator"
          labels={{ close: 'Dismiss generator' }} className="sn-workbench-drawer" backdropClassName="sn-workbench-scrim">
          <header className="sn-workbench-head">
            <h2>Study guide generator</h2>
            <button type="button" className={sn.iconBtn} aria-label="Close generator" onClick={() => setGenerationOpen(false)}><Icon name="close" size={17} /></button>
          </header>
          <form className="sn-form" style={{ marginTop: '14px' }} onSubmit={generate}>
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

            {/* One-click Specialized Study Format Mode for AI Generation */}
            <fieldset className="sn-guide" disabled={disabled}>
              <legend className="sn-field" style={{ marginBottom: '4px' }}>Study format</legend>
              <div className={sn.segBar}>
                {STUDY_FORMATS.map(fmt => (
                  <button
                    key={fmt.id}
                    type="button"
                    className={sn.segBtn + (input.studyFormat === fmt.id ? ' ' + sn.segBtnActive : '')}
                    aria-pressed={input.studyFormat === fmt.id}
                    onClick={() => changeStudyFormat(fmt.id as StudyFormat)}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </fieldset>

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
            <AiButton
              variant="solid"
              disabled={disabled}
              loadingLabel={['Drafting guide', 'Typesetting', 'Building PDF']}
              doneLabel="Started"
              onClick={async () => {
                const source = input.mode === 'topic' ? { topic: input.topic.trim() } : input.mode === 'notes'
                  ? { notes: (notes.trim() || serializeDocumentToPlainNotes(blockDoc)).trim() } : { filePath: attachments.some(item => item.path === input.attachment) ? input.attachment : '' };
                if (!Object.values(source)[0]) {
                  toast('Choose material for your notes first.');
                  throw new Error('Missing material');
                }
                await startNotesJob({
                  ...noteInput(source, appearance, input.illustrations, guide, catalog.selected?.id ?? '', input.studyFormat),
                  scope,
                });
              }}
            >
              {job.busy ? 'Generating…' : 'Generate PDF'}
            </AiButton>
            {job.busy && <GenStatus label="Generating study notes" />}
          </div>
          {job.error && <div className="notes-result is-error"><p role="alert">{job.error}</p></div>}
          {job.status && (
            <div className="notes-result">
              <p role="status">{job.status}</p>
              {job.file && (
                <div className={sn.rowWrap}>
                  <a className="action primary" href={job.file} download><Icon name="download" size={17} /> Download PDF</a>
                  {completedNoteId && (
                    <>
                      <a className="action secondary" href={noteExportPath(completedNoteId, 'md')} download><Icon name="download" size={16} /> Markdown (.md)</a>
                      <a className="action secondary" href={noteExportPath(completedNoteId, 'html')} download><Icon name="download" size={16} /> HTML (.html)</a>
                      <a className="action secondary" href={noteExportPath(completedNoteId, 'docx')} download><Icon name="download" size={16} /> DOCX (.docx)</a>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </form>
        {input.mode !== 'notes' && <section className="sn-panel">{editor}</section>}
        <SavedPdfs file={job.file} ready={ready} onOpenInEditor={id => void loadSavedDocumentIntoEditor(id, true)} />
        </WorkspaceDrawer>
      </section>
    </div>
    </MotionConfig>
  );
}
