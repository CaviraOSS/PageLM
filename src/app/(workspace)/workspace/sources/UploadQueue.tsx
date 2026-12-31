'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Icon } from '../../_components/Icon';
import { taskPath } from '../planner/task-data';
import { buildSourceUpload, sourceBytes } from './source-data';

export type UploadPicker = { choose: () => void };
type QueueRow = { id: number; file: File; progress: number; status: string; error?: boolean };

const UploadQueue = forwardRef<UploadPicker, {
  taskId: string;
  taskName?: string;
  disabled: boolean;
  toast: (message: string) => void;
  reload: () => Promise<void>;
}>(function UploadQueue({ taskId, taskName, disabled, toast, reload }, ref) {
  const input = useRef<HTMLInputElement>(null);
  const active = useRef<XMLHttpRequest | null>(null);
  const rowId = useRef(0);
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => () => {
    const request = active.current;
    active.current = null;
    request?.abort();
  }, []);

  const choose = () => {
    if (disabled || active.current) return;
    if (!taskId) { toast('Choose a planner task first.'); return; }
    input.current?.click();
  };
  useImperativeHandle(ref, () => ({ choose }));

  function add(files: File[]) {
    if (!files.length || disabled || active.current) return;
    if (!taskId) { toast('Choose a planner task first.'); return; }
    if (rows.length + files.length > 4) { toast('Choose up to 4 files at a time. Clear the queue to add more.'); return; }
    let form: FormData;
    try { form = buildSourceUpload(files); }
    catch (error) { if (error instanceof Error) toast(error.message); return; }
    const batch = files.map(file => ({ id: ++rowId.current, file, progress: 0, status: 'Uploading…' }));
    const batchIds = new Set(batch.map(item => item.id));
    const xhr = new XMLHttpRequest();
    active.current = xhr;
    setRows(current => [...current, ...batch]);
    setUploading(true);
    const update = (values: Partial<QueueRow>) => {
      setRows(current => current.map(row => batchIds.has(row.id) ? { ...row, ...values } : row));
    };
    const complete = (error?: string) => {
      if (active.current !== xhr) return;
      active.current = null;
      setUploading(false);
      if (error) update({ status: error, error: true });
      else {
        update({ progress: 100, status: 'Uploaded' });
        void reload();
        toast(`Uploaded ${files.length} file${files.length === 1 ? '' : 's'}.`);
      }
    };
    xhr.upload.onprogress = event => {
      if (!event.lengthComputable || active.current !== xhr) return;
      const progress = Math.round(event.loaded / event.total * 100);
      update({ progress, status: `Uploading… ${progress}%` });
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) complete();
      else complete(xhr.status === 409 ? 'Source storage is full or this task reached its file limit.' : 'Upload failed. Check the file and try again.');
    };
    xhr.onerror = xhr.ontimeout = () => complete('Upload failed. Check the file and try again.');
    try {
      xhr.open('POST', `${taskPath(taskId)}/files`);
      xhr.timeout = 60000;
      xhr.send(form);
    } catch { complete('Upload failed. Check the file and try again.'); }
  }

  const clear = () => {
    const request = active.current;
    active.current = null;
    request?.abort();
    if (request) void reload();
    setUploading(false);
    setRows([]);
  };

  return (
    <>
      <input ref={input} type="file" accept=".pdf,.docx,.txt,.md" multiple hidden onChange={event => {
        add(Array.from(event.currentTarget.files ?? []));
        event.currentTarget.value = '';
      }} />
      <button className={`drop-area texture-surface glass-drop${dragging ? ' is-dragover' : ''}`} id="libraryDrop"
        type="button" aria-disabled={disabled || uploading} onClick={choose}
        onDragOver={event => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = taskId && !disabled && !uploading ? 'copy' : 'none';
          setDragging(true);
        }}
        onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
        onDrop={event => { event.preventDefault(); setDragging(false); add(Array.from(event.dataTransfer.files)); }}>
        <span className="drop-art" aria-hidden="true"><i><Icon name="file" size={24} /></i><i><Icon name="plus" size={23} /></i></span>
        <span><strong>{taskName ? `Drop study materials for ${taskName}` : 'Drop study materials here'}</strong>
          <span>{taskId ? 'or choose PDF, DOCX, TXT or Markdown files · up to 1 MB each' : 'Choose a planner task above, then add files · up to 1 MB each'}</span></span>
      </button>
      {rows.length > 0 && (
        <div className="studio-upload">
          <div className="studio-upload-head"><span>Upload queue</span><button type="button" className="studio-upload-clear" onClick={clear}>Clear</button></div>
          <ul className="studio-upload-list" aria-live="polite">
            {rows.map(row => (
              <li className={`studio-upload-row${row.error ? ' has-error' : ''}${row.status === 'Uploaded' ? ' is-done' : ''}`} key={row.id}>
                <div className="studio-upload-copy"><strong>{row.file.name}</strong><small>{row.status} · {sourceBytes(row.file.size)}</small></div>
                <span className="studio-upload-bar" aria-hidden="true"><i style={{ width: `${row.progress}%` }} /></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
});

export default UploadQueue;
