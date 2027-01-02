'use client';

import { useEffect, useId, useState } from 'react';
import { Icon } from '../../_components/Icon';
import TaskSourceDialog from '../planner/TaskSourceDialog';
import { previewExcerpt, readSourcePreview, sourceActions, sourceBytes, sourceDate, sourceExt, sourceGroup, sourcePath, taskStatuses, type Source, type SourceAction, type SourcePreview } from './source-data';

export function SourceTaskLine({ source }: { source: Source }) {
  const { task } = source;
  const status = taskStatuses[task.status];
  const due = sourceDate(task.dueAt, true);
  return <small className="source-task-line">
    <span className="source-task-name">{task.title}</span>
    {status && <><span className="source-sep" aria-hidden="true">·</span><span className={`source-status status-${task.status}`}>{status}</span></>}
    {due && <><span className="source-sep" aria-hidden="true">·</span><span>Due {due}</span></>}
  </small>;
}

export function SourceFileIcon({ source }: { source: Source }) {
  return <span className={`file-icon file-${sourceGroup(source)}`}><b>{sourceExt(source)}</b></span>;
}

export function SourceMeta({ source, preview, includeType }: { source: Source; preview?: SourcePreview; includeType?: boolean }) {
  const uploaded = sourceDate(source.uploadedAt || preview?.uploadedAt);
  return <span className="source-meta">
    {includeType && <span>{sourceExt(source)} file</span>}
    <span>{sourceBytes(source.size)}</span>
    {uploaded && <span>Added {uploaded}</span>}
    {source.task.course && <span>{source.task.course}</span>}
  </span>;
}

export default function SourceReader({ source, trigger, fallback, preview, cachePreview, onClose, onStudy, busy, toast }: {
  source: Source | undefined;
  trigger: HTMLElement;
  fallback: () => HTMLElement | null;
  preview: SourcePreview | undefined;
  cachePreview: (path: string, preview: SourcePreview) => void;
  onClose: () => void;
  onStudy: (action: SourceAction, source: Source) => void;
  busy: boolean;
  toast: (message: string) => void;
}) {
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const textId = useId();
  const path = source ? sourcePath(source) : '';

  useEffect(() => {
    if (!path || preview) return;
    const controller = new AbortController();
    void readSourcePreview(path, controller.signal).then(result => {
      if (!controller.signal.aborted) cachePreview(path, result);
    }, reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Could not load the source preview.');
    });
    return () => controller.abort();
  }, [path, cachePreview, preview, retry]);

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast('Extracted text copied.'); }
    catch { toast('Could not copy the preview text.'); }
  };
  const long = (preview?.text.length ?? 0) > 1800;
  const shown = previewExcerpt(preview?.text ?? '', expanded);
  return (
    <TaskSourceDialog trigger={trigger} fallback={fallback} title={source?.originalName ?? 'Source unavailable'}
      label={source ? `Source: ${source.originalName}` : undefined} onClose={onClose}>
      {source ? <div className="source-reader">
        <div className="source source-dialog-card source-reader-card">
          <SourceFileIcon source={source} />
          <span className="file-text">
            <b>{source.originalName}</b>
            <SourceMeta source={source} preview={preview} includeType />
            <SourceTaskLine source={source} />
          </span>
        </div>
        <div className="source-reader-toolbar">
          {preview ? <div className="source-reader-stats">
            <span>{preview.chars.toLocaleString()} characters</span>
            <span>{preview.words.toLocaleString()} words</span>
            <span>{preview.words ? `About ${Math.max(1, Math.round(preview.words / 200))} min read` : 'No words detected'}</span>
            {preview.truncated && <span>Preview limited</span>}
          </div> : <span className="source-reader-hint">{error ? 'Extracted text unavailable' : 'Extracting text…'}</span>}
          <div className="source-reader-tools">
            {preview?.text && <button className="action secondary source-copy" type="button" onClick={() => void copy(preview.text)}><Icon name="copy" size={15} /> Copy text</button>}
            <a className="action secondary" href={path} download><Icon name="download" size={15} /> Download</a>
          </div>
        </div>
        {preview ? <>
          <pre className="source-preview-text" id={textId} tabIndex={0} aria-label={`Extracted text from ${source.originalName}`}>{shown}</pre>
          {long && <button className="source-reader-toggle" type="button" aria-expanded={expanded} aria-controls={textId}
            onClick={() => setExpanded(value => !value)}>{expanded ? 'Show less' : `Show full preview (${preview.text.length.toLocaleString()} characters)`}</button>}
          {preview.truncated && <p className="source-reader-note">This preview is limited to the first 200,000 characters. Download the file to read all of it.</p>}
        </> : error ? <div className="source-reader-state source-reader-error" role="alert">
          <div><strong>Could not load preview</strong><p>{error}</p></div>
          <button className="action secondary" type="button" onClick={() => { setError(''); setRetry(value => value + 1); }}>Try again</button>
        </div> : <div className="source-reader-state" role="status">
          <span className="source-reader-spinner" aria-hidden="true" />
          <div><strong>Reading this source</strong><p>Extracting readable text for preview. Larger files may take a moment.</p></div>
        </div>}
        <div className="bottom-actions source-dialog-actions source-reader-actions">
          {sourceActions.map(item => (
            <button key={item.id} className={`action ${item.id === 'ask' ? 'primary' : 'secondary'}`} type="button" disabled={busy}
              onClick={() => onStudy(item.id, source)}><Icon name={item.icon} size={17} /> {item.label}</button>
          ))}
        </div>
      </div> : <div className="source-reader"><p className="source-reader-note">This source is no longer available. Close this dialog to continue.</p></div>}
    </TaskSourceDialog>
  );
}
