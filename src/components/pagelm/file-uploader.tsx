// Clean-room PageLM recreation inspired by the public Wensity UI "File Uploader"
// component (https://ui.wensity.com/components/file-uploader): a dashed drop
// tray with one solid pick button and a typed file queue with per-file progress,
// error and remove controls. No upstream source copied.
'use client';

import { useCallback, useId, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { FileText, FileImage, FileVideo, FileArchive, File as FileGeneric, Upload, X, Check, AlertCircle } from 'lucide-react';
import { formatBytes } from '@/app/(workspace)/_components/workspace-api';
import './file-uploader.css';

export type FileUploaderProps = {
  accept?: string;
  maxFiles?: number;
  maxSize?: number;
  disabled?: boolean;
  title?: string;
  hint?: string;
  buttonLabel?: string;
  className?: string;
  inputId?: string;
  onUpload: (file: File, onProgress: (percent: number) => void) => Promise<void>;
  onReject?: (message: string) => void;
  children?: ReactNode;
};

type Row = {
  id: string;
  name: string;
  size: number;
  type: string;
  progress: number;
  status: 'queued' | 'uploading' | 'success' | 'error';
  error?: string;
};

function iconFor(type: string, name: string, className: string) {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (type.startsWith('image/')) return <FileImage className={className} strokeWidth={1.6} />;
  if (type.startsWith('video/') || ext === 'mp4' || ext === 'mov' || ext === 'webm') return <FileVideo className={className} strokeWidth={1.6} />;
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return <FileArchive className={className} strokeWidth={1.6} />;
  if (['pdf', 'doc', 'docx', 'txt', 'md', 'markdown', 'epub', 'pptx', 'xlsx', 'csv', 'bib', 'ris'].includes(ext)) {
    return <FileText className={className} strokeWidth={1.6} />;
  }
  return <FileGeneric className={className} strokeWidth={1.6} />;
}

function accepts(file: File, accept?: string): boolean {
  if (!accept || accept.trim() === '' || accept.includes('*/*')) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return accept.split(',').map(token => token.trim().toLowerCase()).filter(Boolean).some(token => {
    if (token.startsWith('.')) return name.endsWith(token);
    if (token.endsWith('/*')) return type.startsWith(token.slice(0, -1));
    return type === token;
  });
}

export function FileUploader({
  accept,
  maxFiles = 4,
  maxSize = 1048576,
  disabled = false,
  title = 'Drop files here to import',
  hint = 'Drag & drop or choose from this device',
  buttonLabel = 'Choose files',
  className,
  onUpload,
  onReject,
  children,
  inputId: inputIdProp,
}: FileUploaderProps) {
  const autoId = useId();
  const inputId = inputIdProp ?? autoId;
  const input = useRef<HTMLInputElement>(null);
  const rowId = useRef(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const reject = useCallback((message: string) => {
    setProblem(message);
    onReject?.(message);
  }, [onReject]);

  const start = useCallback(async (files: File[]) => {
    if (!files.length || disabled || busy) return;
    setProblem('');
    if (files.length > maxFiles) {
      reject(`Choose up to ${maxFiles} files at a time.`);
      return;
    }
    const invalid = files.find(file => !accepts(file, accept));
    if (invalid) {
      reject(`“${invalid.name}” is not a supported file type.`);
      return;
    }
    const large = files.find(file => file.size > maxSize);
    if (large) {
      reject(`“${large.name}” exceeds the ${formatBytes(maxSize)} per-file limit.`);
      return;
    }

    const batch: Row[] = files.map(file => ({
      id: `fu-${++rowId.current}`,
      name: file.name,
      size: file.size,
      type: file.type,
      progress: 0,
      status: 'queued',
    }));
    setRows(previous => [...batch, ...previous].slice(0, 10));
    setBusy(true);

    const patch = (id: string, next: Partial<Row>) => {
      setRows(previous => previous.map(row => (row.id === id ? { ...row, ...next } : row)));
    };

    for (let index = 0; index < files.length; index += 1) {
      const row = batch[index];
      const file = files[index];
      patch(row.id, { status: 'uploading' });
      try {
        await onUpload(file, percent => patch(row.id, { progress: Math.min(100, Math.round(percent)) }));
        patch(row.id, { status: 'success', progress: 100 });
      } catch (error) {
        patch(row.id, { status: 'error', error: error instanceof Error ? error.message : 'Upload failed.' });
      }
    }
    setBusy(false);
  }, [accept, busy, disabled, maxFiles, maxSize, onUpload, reject]);

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled || busy) return;
    const files = Array.from(event.dataTransfer.files ?? []);
    void start(files);
  };

  return (
    <div className={`pl-fu${className ? ` ${className}` : ''}`} data-file-uploader="">
      <div
        className={`pl-fu__tray${dragging ? ' is-drag' : ''}`}
        onDragOver={event => { event.preventDefault(); if (!disabled && !busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <span className="pl-fu__glyph" aria-hidden="true"><Upload size={16} strokeWidth={1.6} /></span>
        <div className="pl-fu__copy">
          <p className="pl-fu__title">{title}</p>
          <p className="pl-fu__hint">{hint}</p>
        </div>
        <input
          ref={input}
          id={inputId}
          type="file"
          multiple
          hidden
          accept={accept}
          onChange={event => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            void start(files);
          }}
        />
        <button
          type="button"
          className="pl-fu__button"
          disabled={disabled || busy}
          onClick={() => input.current?.click()}
        >
          {busy ? 'Uploading…' : buttonLabel}
        </button>
      </div>
      {problem ? <p className="pl-fu__problem" role="alert">{problem}</p> : null}
      {children}
      {rows.length > 0 ? (
        <ul className="pl-fu__rows" aria-label="File uploads">
          {rows.map(row => (
            <li key={row.id} className="pl-fu__row" data-status={row.status}>
              <span className="pl-fu__icon" aria-hidden="true">{iconFor(row.type, row.name, 'pl-fu__icon-svg')}</span>
              <span className="pl-fu__meta">
                <span className="pl-fu__name">{row.name}</span>
                <span className="pl-fu__sub">
                  {formatBytes(row.size)}
                  {row.status === 'uploading' ? ` · ${row.progress}%` : ''}
                  {row.status === 'error' && row.error ? ` · ${row.error}` : ''}
                </span>
                {row.status === 'uploading' ? (
                  <span className="pl-fu__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.progress}>
                    <span style={{ width: `${row.progress}%` }} />
                  </span>
                ) : null}
              </span>
              <span className="pl-fu__state" aria-hidden="true">
                {row.status === 'success' ? <Check size={14} strokeWidth={1.8} /> : null}
                {row.status === 'error' ? <AlertCircle size={14} strokeWidth={1.8} /> : null}
              </span>
              {row.status !== 'uploading' ? (
                <button type="button" className="pl-fu__remove" aria-label={`Remove ${row.name} from list`}
                  onClick={() => setRows(previous => previous.filter(item => item.id !== row.id))}>
                  <X size={13} strokeWidth={1.6} />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default FileUploader;
