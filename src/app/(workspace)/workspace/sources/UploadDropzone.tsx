// UploadDropzone — original clean-room PageLM component.
// Built from observing the Bencho Upload Dropzone interaction spec
// (https://bencho.dev/blocks/upload-dropzone, Bencho Pro — no upstream source copied).
// Observable behaviour matched:
// - Recessed paper-tray dropzone where floating document sheets settle into the tray on
//   drag-over, oversize/invalid batches trigger a physical horizontal refusal shake, and
//   active uploads stream real XHR progress with live percentage ticks, Cancel abort,
//   retry, and an accessible file picker fallback.
'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, FileText, RotateCcw, Upload, X } from 'lucide-react';
import { formatBytes } from '../../_components/workspace-api';

export type UploadDropzoneHandle = {
  choose: () => void;
};

type UploadRow = {
  id: number;
  file: File;
  progress: number;
  state: 'queued' | 'uploading' | 'done' | 'error' | 'cancelled';
  message: string;
};

export type UploadDropzoneProps = {
  accept: string;
  maxFiles?: number;
  maxBytes?: number;
  disabled?: boolean;
  title?: string;
  subtitle?: string;
  endpoint: string;
  mode?: 'single' | 'batch';
  extraFields?: Record<string, string | undefined>;
  validateBatch?: (files: File[]) => string | null;
  onComplete?: (responses: unknown[]) => void;
  onError?: (message: string) => void;
  inputId?: string;
};

const DROPZONE_CSS = `
.plm-udz {
  display: grid;
  gap: 10px;
}
.plm-udz-tray {
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 22px 18px;
  border-radius: 14px;
  border: 1px dashed rgba(255, 255, 255, 0.16);
  background: #050506;
  color: #f0f0f5;
  text-align: center;
  cursor: pointer;
  overflow: hidden;
  transition: border-color 180ms ease, background-color 180ms ease;
}
.plm-udz-tray:hover:not(:disabled) {
  border-color: rgba(255, 255, 255, 0.3);
  background: #08080a;
}
.plm-udz-tray.is-drag {
  border-style: solid;
  border-color: #ffffff;
  background: #0c0c10;
}
.plm-udz-tray.is-refused {
  border-color: #e57a84;
  background: #14080a;
}
.plm-udz-tray:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
.plm-udz-tray:focus-visible {
  outline: 2px solid #ffffff;
  outline-offset: 2px;
}
.plm-udz-pocket {
  position: relative;
  width: 72px;
  height: 54px;
  display: grid;
  place-items: center;
}
.plm-udz-sheet {
  position: absolute;
  width: 40px;
  height: 46px;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: #141418;
  display: grid;
  place-items: center;
  color: #d8d8e2;
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.55);
}
.plm-udz-sheet.is-back {
  background: #0e0e12;
  border-color: rgba(255, 255, 255, 0.1);
}
.plm-udz-lip {
  position: absolute;
  left: 6px;
  right: 6px;
  bottom: 0;
  height: 22px;
  border-radius: 6px 6px 9px 9px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: linear-gradient(180deg, #17171c 0%, #0d0d11 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1);
}
.plm-udz-copy {
  display: grid;
  gap: 3px;
}
.plm-udz-copy strong {
  font-size: 13.5px;
  font-weight: 600;
  color: #f4f4f7;
}
.plm-udz-copy small {
  font-size: 12px;
  color: #8f8f9b;
}
.plm-udz-refusal {
  margin: 0;
  padding: 8px 11px;
  border-radius: 9px;
  border: 1px solid #592a31;
  background: #16090b;
  color: #f7b0b8;
  font-size: 12px;
}
.plm-udz-queue {
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: #050506;
  padding: 10px 12px;
  display: grid;
  gap: 8px;
}
.plm-udz-qhead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: #9393a0;
}
.plm-udz-qlist {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
.plm-udz-row {
  display: grid;
  gap: 5px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: #08080a;
}
.plm-udz-row-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.plm-udz-row-info {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}
.plm-udz-row-info strong {
  font-size: 12.5px;
  font-weight: 550;
  color: #f0f0f5;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plm-udz-row-info small {
  font-size: 11px;
  color: #8b8b97;
  white-space: nowrap;
}
.plm-udz-row-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.plm-udz-mini {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: #101014;
  color: #dcdce6;
  font-size: 11px;
  cursor: pointer;
}
.plm-udz-mini:hover { background: #1a1a22; color: #ffffff; }
.plm-udz-bar {
  height: 3px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}
.plm-udz-bar > i {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: #f4f4f7;
  transition: width 120ms linear;
}
.plm-udz-row.is-error .plm-udz-bar > i { background: #e87a84; }
.plm-udz-row.is-done .plm-udz-bar > i { background: #8fd4b0; }
`;

export const UploadDropzone = forwardRef<UploadDropzoneHandle, UploadDropzoneProps>(
  function UploadDropzone(
    {
      accept,
      maxFiles = 4,
      maxBytes = 1048576,
      disabled = false,
      title = 'Drop files into the tray or choose from your device',
      subtitle = 'PDF, DOCX, TXT, Markdown, EPUB, PPTX, XLSX, images · up to 1 MB each · max 4 per batch',
      endpoint,
      mode = 'single',
      extraFields,
      validateBatch,
      onComplete,
      onError,
      inputId,
    },
    ref,
  ) {
    const reduced = useReducedMotion();
    const inputRef = useRef<HTMLInputElement>(null);
    const xhrRef = useRef<XMLHttpRequest | null>(null);
    const rowIdRef = useRef(0);
    const cancelledRef = useRef(false);

    const [dragging, setDragging] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [rows, setRows] = useState<UploadRow[]>([]);
    const [refusal, setRefusal] = useState('');
    const [shakeCount, setShakeCount] = useState(0);

    useEffect(() => {
      return () => {
        cancelledRef.current = true;
        xhrRef.current?.abort();
        xhrRef.current = null;
      };
    }, []);

    const refuse = useCallback(
      (message: string) => {
        setRefusal(message);
        setShakeCount(c => c + 1);
        onError?.(message);
      },
      [onError],
    );

    const choose = useCallback(() => {
      if (disabled || uploading) return;
      inputRef.current?.click();
    }, [disabled, uploading]);

    useImperativeHandle(ref, () => ({ choose }), [choose]);

    const uploadOneXhr = useCallback(
      (form: FormData, onProgress: (pct: number) => void): Promise<unknown> =>
        new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhrRef.current = xhr;
          xhr.upload.onprogress = e => {
            if (!e.lengthComputable || xhrRef.current !== xhr) return;
            onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
          };
          xhr.onload = () => {
            if (xhrRef.current === xhr) xhrRef.current = null;
            let parsed: unknown = null;
            try {
              parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
            } catch {}
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(parsed);
            } else {
              const serverErr =
                parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
                  ? (parsed as { error: string }).error
                  : xhr.status === 409
                    ? 'Storage limit reached for this target.'
                    : 'Upload failed (HTTP ' + xhr.status + ').';
              reject(new Error(serverErr));
            }
          };
          xhr.onabort = () => {
            if (xhrRef.current === xhr) xhrRef.current = null;
            reject(new DOMException('Upload cancelled', 'AbortError'));
          };
          xhr.onerror = xhr.ontimeout = () => {
            if (xhrRef.current === xhr) xhrRef.current = null;
            reject(new Error('Upload failed. Check your connection and try again.'));
          };
          xhr.open('POST', endpoint);
          xhr.timeout = 60000;
          xhr.send(form);
        }),
      [endpoint],
    );

    const startUpload = useCallback(
      async (files: File[]) => {
        if (!files.length || disabled || uploading) return;
        setRefusal('');

        if (files.length > maxFiles) {
          refuse('Choose up to ' + maxFiles + ' files at a time.');
          return;
        }
        const tooBig = files.find(f => f.size > maxBytes);
        if (tooBig) {
          refuse('“' + tooBig.name + '” exceeds the ' + formatBytes(maxBytes) + ' per-file limit.');
          return;
        }
        if (validateBatch) {
          const problem = validateBatch(files);
          if (problem) {
            refuse(problem);
            return;
          }
        }

        const batch: UploadRow[] = files.map(file => ({
          id: ++rowIdRef.current,
          file,
          progress: 0,
          state: 'queued',
          message: 'Queued',
        }));

        cancelledRef.current = false;
        setRows(prev => [...batch, ...prev].slice(0, 8));
        setUploading(true);

        const updateRow = (id: number, patch: Partial<UploadRow>) => {
          setRows(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)));
        };

        const responses: unknown[] = [];
        try {
          if (mode === 'batch') {
            const form = new FormData();
            for (const f of files) form.append('files', f, f.name);
            if (extraFields) {
              for (const [k, v] of Object.entries(extraFields)) {
                if (v) form.append(k, v);
              }
            }
            for (const row of batch) updateRow(row.id, { state: 'uploading', message: 'Uploading…' });
            const res = await uploadOneXhr(form, pct => {
              for (const row of batch) updateRow(row.id, { progress: pct, message: 'Uploading ' + pct + '%' });
            });
            responses.push(res);
            for (const row of batch) updateRow(row.id, { progress: 100, state: 'done', message: 'Uploaded' });
          } else {
            for (const row of batch) {
              if (cancelledRef.current) {
                updateRow(row.id, { state: 'cancelled', message: 'Cancelled' });
                continue;
              }
              updateRow(row.id, { state: 'uploading', message: 'Uploading…' });
              const form = new FormData();
              form.append('file', row.file, row.file.name);
              if (extraFields) {
                for (const [k, v] of Object.entries(extraFields)) {
                  if (v) form.append(k, v);
                }
              }
              try {
                const res = await uploadOneXhr(form, pct => {
                  updateRow(row.id, { progress: pct, message: 'Uploading ' + pct + '%' });
                });
                responses.push(res);
                updateRow(row.id, { progress: 100, state: 'done', message: 'Uploaded' });
              } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') {
                  updateRow(row.id, { state: 'cancelled', message: 'Cancelled' });
                } else {
                  const msg = err instanceof Error ? err.message : 'Upload failed.';
                  updateRow(row.id, { state: 'error', message: msg });
                  onError?.(msg);
                }
              }
            }
          }
          if (responses.length > 0) onComplete?.(responses);
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            for (const row of batch) {
              updateRow(row.id, { state: 'cancelled', message: 'Cancelled' });
            }
          } else {
            const msg = err instanceof Error ? err.message : 'Upload failed.';
            for (const row of batch) updateRow(row.id, { state: 'error', message: msg });
            onError?.(msg);
          }
        } finally {
          setUploading(false);
        }
      },
      [disabled, uploading, maxFiles, maxBytes, validateBatch, refuse, mode, extraFields, uploadOneXhr, onComplete, onError],
    );

    const cancelActive = () => {
      cancelledRef.current = true;
      xhrRef.current?.abort();
      xhrRef.current = null;
      setUploading(false);
    };

    return (
      <div className="plm-udz" data-upload-dropzone="">
        <style>{DROPZONE_CSS}</style>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          hidden
          accept={accept}
          onChange={e => {
            const picked = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            void startUpload(picked);
          }}
        />

        <motion.button
          key={shakeCount}
          type="button"
          className={'plm-udz-tray' + (dragging ? ' is-drag' : '') + (refusal ? ' is-refused' : '')}
          disabled={disabled || uploading}
          onClick={choose}
          animate={shakeCount > 0 && !reduced ? { x: [0, -8, 8, -5, 5, -2, 0] } : { x: 0 }}
          transition={{ duration: 0.36, ease: 'easeInOut' }}
          onDragOver={e => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = disabled || uploading ? 'none' : 'copy';
            setDragging(true);
          }}
          onDragLeave={e => {
            if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) {
              setDragging(false);
            }
          }}
          onDrop={e => {
            e.preventDefault();
            setDragging(false);
            void startUpload(Array.from(e.dataTransfer.files));
          }}
        >
          <div className="plm-udz-pocket" aria-hidden="true">
            <motion.span
              className="plm-udz-sheet is-back"
              animate={reduced ? {} : dragging ? { y: -10, x: -10, rotate: -9 } : { y: -3, x: -6, rotate: -5 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            />
            <motion.span
              className="plm-udz-sheet"
              animate={reduced ? {} : dragging ? { y: -14, x: 4, rotate: 4, scale: 1.05 } : { y: -5, x: 3, rotate: 2, scale: 1 }}
              transition={{ type: 'spring', stiffness: 340, damping: 24 }}
            >
              {uploading ? <Upload size={16} /> : <FileText size={16} />}
            </motion.span>
            <span className="plm-udz-lip" />
          </div>

          <div className="plm-udz-copy">
            <strong>{dragging ? 'Release to drop into PageLM' : uploading ? 'Uploading to your library…' : title}</strong>
            <small>{subtitle}</small>
          </div>
        </motion.button>

        {refusal && <p className="plm-udz-refusal" role="alert">{refusal}</p>}

        <AnimatePresence>
          {rows.length > 0 && (
            <motion.div
              className="plm-udz-queue"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              aria-live="polite"
            >
              <div className="plm-udz-qhead">
                <span>Upload tray ({rows.length})</span>
                <div className="plm-udz-row-actions">
                  {uploading && (
                    <button type="button" className="plm-udz-mini" onClick={cancelActive}>
                      <X size={11} /> Cancel upload
                    </button>
                  )}
                  <button
                    type="button"
                    className="plm-udz-mini"
                    onClick={() => {
                      cancelActive();
                      setRows([]);
                      setRefusal('');
                    }}
                  >
                    Clear
                  </button>
                </div>
              </div>
              <ul className="plm-udz-qlist">
                {rows.map(row => (
                  <li
                    key={row.id}
                    className={'plm-udz-row' + (row.state === 'error' ? ' is-error' : '') + (row.state === 'done' ? ' is-done' : '')}
                  >
                    <div className="plm-udz-row-top">
                      <div className="plm-udz-row-info">
                        {row.state === 'done' ? (
                          <Check size={13} color="#8fd4b0" aria-hidden="true" />
                        ) : (
                          <FileText size={13} color="#8f8f9c" aria-hidden="true" />
                        )}
                        <strong>{row.file.name}</strong>
                        <small>{row.message} · {formatBytes(row.file.size)}</small>
                      </div>
                      {(row.state === 'error' || row.state === 'cancelled') && !uploading && (
                        <button type="button" className="plm-udz-mini" onClick={() => void startUpload([row.file])}>
                          <RotateCcw size={11} /> Retry
                        </button>
                      )}
                    </div>
                    <span className="plm-udz-bar" aria-hidden="true">
                      <i style={{ width: row.progress + '%' }} />
                    </span>
                  </li>
                ))}
              </ul>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  },
);

export default UploadDropzone;
