'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon';
import { useWorkspace } from './WorkspaceProvider';
import {
  ApiClientError,
  apiRequest,
  jsonInit,
  type LibrarySource,
  type NotebookRecord,
  type NotebookSourceRecord,
} from './workspace-api';

export type SourcePickerProps = {
  notebookId?: string;
  explicitNotebookId?: string;
  onNotebookChange?: (notebookId: string) => void;
  selectedSourceIds: string[];
  onSourcesChange: (sourceIds: string[]) => void;
  lockedNotebook?: boolean;
  compact?: boolean;
  embeddedOpen?: boolean;
  disabled?: boolean;
  label?: string;
  autoOpen?: boolean;
  handoffKey?: string;
  preloaded?: boolean;
  notice?: string;
  onNoticeChange?: (notice: string) => void;
  onNotebookUnavailable?: (reason: 'archived' | 'not_found', title?: string) => void;
  onReconcileSources?: (notebookId: string, readyIds: ReadonlySet<string>) => void;
};

export default function SourcePicker({
  notebookId,
  explicitNotebookId,
  onNotebookChange,
  selectedSourceIds,
  onSourcesChange,
  lockedNotebook = false,
  compact = false,
  embeddedOpen,
  disabled = false,
  label = 'Notebook & sources',
  autoOpen = false,
  handoffKey = '',
  preloaded = false,
  notice = '',
  onNoticeChange,
  onNotebookUnavailable,
  onReconcileSources,
}: SourcePickerProps) {
  const { ready, notebooks, activeNotebookId, setActiveNotebookId, refreshNotebooks, navigate, toast } = useWorkspace();
  const resolvedNotebookId = notebookId || activeNotebookId;
  const activeNotebooks = notebooks.filter(nb => !nb.archivedAt);

  const [expanded, setOpen] = useState(!compact || autoOpen);
  const open = embeddedOpen ?? expanded;
  const [sourcePage, setSourcePage] = useState<{
    notebookId: string;
    notebook?: NotebookRecord;
    items: NotebookSourceRecord[];
  }>();
  const hasLoadedForNotebook = sourcePage?.notebookId === resolvedNotebookId;
  const notebookSources = hasLoadedForNotebook ? sourcePage.items : [];
  const matchedNotebook =
    notebooks.find(nb => nb.id === resolvedNotebookId) ??
    (hasLoadedForNotebook ? sourcePage.notebook ?? null : null);
  const currentNotebook = matchedNotebook ?? (!explicitNotebookId ? activeNotebooks[0] ?? null : null);

  const [librarySources, setLibrarySources] = useState<LibrarySource[]>([]);
  const [showReuse, setShowReuse] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState('');
  const [draftInstructions, setDraftInstructions] = useState('');
  const [savingId, setSavingId] = useState('');
  const [linkingId, setLinkingId] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const loadRevision = useRef(0);
  const currentNotebookId = useRef(resolvedNotebookId);
  currentNotebookId.current = resolvedNotebookId;
  const callbacksRef = useRef({
    onNotebookUnavailable,
    onReconcileSources,
    onSourcesChange,
    selectedSourceIds,
  });
  callbacksRef.current = {
    onNotebookUnavailable,
    onReconcileSources,
    onSourcesChange,
    selectedSourceIds,
  };
  const selectId = useId();

  useEffect(() => {
    if (autoOpen) setOpen(true);
  }, [autoOpen, handoffKey]);

  const loadSources = useCallback(async (nbId: string) => {
    if (!ready || !nbId) return;
    const request = ++loadRevision.current;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ ok: true; notebook?: NotebookRecord; items: NotebookSourceRecord[] }>(
        '/api/v1/notebooks/' + encodeURIComponent(nbId) + '/sources?limit=100'
      );
      if (request === loadRevision.current && nbId === currentNotebookId.current) {
        if (data.notebook?.archivedAt) {
          if (callbacksRef.current.onNotebookUnavailable) {
            callbacksRef.current.onNotebookUnavailable('archived', data.notebook.title);
          } else {
            setError(`“${data.notebook.title}” is archived and read-only.`);
            if (callbacksRef.current.selectedSourceIds.length) callbacksRef.current.onSourcesChange([]);
          }
          return;
        }
        setSourcePage({ notebookId: nbId, notebook: data.notebook, items: data.items });
        const readyIds = new Set(data.items.filter(item => item.state === 'ready').map(item => item.id));
        if (callbacksRef.current.onReconcileSources) {
          callbacksRef.current.onReconcileSources(nbId, readyIds);
        } else if (callbacksRef.current.selectedSourceIds.some(id => !readyIds.has(id))) {
          callbacksRef.current.onSourcesChange(callbacksRef.current.selectedSourceIds.filter(id => readyIds.has(id)));
        }
      }
    } catch (err) {
      if (request === loadRevision.current && nbId === currentNotebookId.current) {
        if (
          err instanceof ApiClientError &&
          (err.status === 404 || err.code === 'not_found') &&
          callbacksRef.current.onNotebookUnavailable
        ) {
          callbacksRef.current.onNotebookUnavailable('not_found');
          return;
        }
        setError(err instanceof Error ? err.message : 'Could not load notebook sources.');
      }
    } finally {
      if (request === loadRevision.current) setLoading(false);
    }
  }, [ready]);

  const loadLibrary = useCallback(async () => {
    if (!ready) return;
    try {
      const data = await apiRequest<{ ok: true; items: LibrarySource[] }>('/api/v1/sources?state=ready&limit=100');
      setLibrarySources(Array.isArray(data.items) ? data.items : []);
    } catch {}
  }, [ready]);

  useEffect(() => {
    if (ready && resolvedNotebookId && open) {
      void loadSources(resolvedNotebookId);
    }
  }, [ready, resolvedNotebookId, open, loadSources]);

  useEffect(() => {
    if (
      ready &&
      resolvedNotebookId &&
      !open &&
      !hasLoadedForNotebook &&
      (selectedSourceIds.length > 0 || Boolean(explicitNotebookId))
    ) {
      void loadSources(resolvedNotebookId);
    }
  }, [ready, resolvedNotebookId, open, hasLoadedForNotebook, selectedSourceIds.length, explicitNotebookId, loadSources]);

  useEffect(() => {
    if (ready && open && showReuse) {
      void loadLibrary();
    }
  }, [ready, open, showReuse, loadLibrary]);

  const handleNotebookSwitch = (nextId: string) => {
    if (!nextId || nextId === resolvedNotebookId) return;
    if (onNotebookChange) onNotebookChange(nextId);
    else setActiveNotebookId(nextId);
    if (selectedSourceIds.length) onSourcesChange([]);
    setEditingId('');
  };

  const toggleSource = (sourceId: string) => {
    if (disabled) return;
    if (selectedSourceIds.includes(sourceId)) {
      onSourcesChange(selectedSourceIds.filter(id => id !== sourceId));
      return;
    }
    if (selectedSourceIds.length >= 8) {
      toast('Select up to 8 sources at once.');
      return;
    }
    onSourcesChange([...selectedSourceIds, sourceId]);
  };

  const saveInstructions = async (source: NotebookSourceRecord) => {
    if (!resolvedNotebookId) return;
    setSavingId(source.id);
    setError('');
    try {
      const res = await apiRequest<{ ok: true; source: NotebookSourceRecord }>(
        '/api/v1/notebooks/' + encodeURIComponent(resolvedNotebookId) + '/sources/' + encodeURIComponent(source.id),
        jsonInit({ instructions: draftInstructions, instructionsRev: source.instructionsRev }, 'PUT')
      );
      if (currentNotebookId.current !== resolvedNotebookId) return;
      setSourcePage(prev => prev?.notebookId === resolvedNotebookId
        ? { ...prev, items: prev.items.map(item => item.id === source.id ? res.source : item) } : prev);
      setEditingId('');
      toast('Source instructions saved.');
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'stale_revision') {
        setError('Instructions changed elsewhere. Reloading latest version.');
        void loadSources(resolvedNotebookId);
      } else {
        setError(err instanceof Error ? err.message : 'Could not save instructions.');
      }
    } finally {
      setSavingId('');
    }
  };

  const linkExistingSource = async (source: LibrarySource) => {
    if (!resolvedNotebookId) return;
    setLinkingId(source.id);
    setError('');
    try {
      const res = await apiRequest<{ ok: true; source: NotebookSourceRecord }>(
        '/api/v1/notebooks/' + encodeURIComponent(resolvedNotebookId) + '/sources/' + encodeURIComponent(source.id),
        jsonInit({ instructions: '' }, 'PUT')
      );
      if (currentNotebookId.current !== resolvedNotebookId) return;
      setSourcePage(prev => ({
        notebookId: resolvedNotebookId,
        notebook: prev?.notebookId === resolvedNotebookId ? prev.notebook : undefined,
        items: [res.source, ...(prev?.notebookId === resolvedNotebookId ? prev.items.filter(item => item.id !== res.source.id) : [])],
      }));
      if (!selectedSourceIds.includes(res.source.id) && selectedSourceIds.length < 8) {
        onSourcesChange([...selectedSourceIds, res.source.id]);
      }
      void refreshNotebooks();
      toast('Linked "' + source.filename + '" to this notebook.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link source.');
    } finally {
      setLinkingId('');
    }
  };

  const uploadFile = async (file: File) => {
    if (!resolvedNotebookId) return;
    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('notebookId', resolvedNotebookId);
      const res = await apiRequest<{ ok: true; source: LibrarySource }>('/api/v1/sources', {
        method: 'POST',
        body: form,
      });
      if (currentNotebookId.current !== resolvedNotebookId) return;
      await loadSources(resolvedNotebookId);
      if (!selectedSourceIds.includes(res.source.id) && selectedSourceIds.length < 8) {
        onSourcesChange([...selectedSourceIds, res.source.id]);
      }
      void refreshNotebooks();
      toast('Uploaded "' + res.source.filename + '".');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload file.');
    } finally {
      setUploading(false);
    }
  };

  const linkedIds = new Set(notebookSources.map(s => s.id));
  const reusableSources = librarySources.filter(s => s.state === 'ready' && !linkedIds.has(s.id));
  const selectedSources = selectedSourceIds
    .map(id => notebookSources.find(s => s.id === id))
    .filter((item): item is NotebookSourceRecord => Boolean(item));
  const notebookSelectOptions =
    currentNotebook && !activeNotebooks.some(nb => nb.id === currentNotebook.id)
      ? [currentNotebook, ...activeNotebooks]
      : activeNotebooks;

  return (
    <div className={"source-picker" + (compact ? " source-picker-compact" : "")} data-source-picker="">
      {embeddedOpen === undefined && <div className="source-picker-bar">
        <button
          type="button"
          className="source-picker-toggle"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => setOpen(v => !v)}
        >
          <Icon name="book" size={14} />
          <span className="source-picker-nb">
            {currentNotebook?.title || (explicitNotebookId && loading ? 'Checking notebook…' : 'General')}
          </span>
          <span className="source-picker-sep" aria-hidden="true">·</span>
          <span className="source-picker-count">
            {selectedSourceIds.length
              ? selectedSourceIds.length + (selectedSourceIds.length === 1 ? ' source selected' : ' sources selected')
              : 'No sources selected'}
          </span>
          <Icon name={open ? "up" : "down"} size={13} />
        </button>
        {selectedSources.length > 0 && (
          <div className="source-picker-chips" aria-label="Selected sources">
            {selectedSources.map(src => (
              <span key={src.id} className="source-picker-chip">
                <span className="source-picker-chip-name">{src.filename}</span>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={'Deselect ' + src.filename}
                  onClick={() => toggleSource(src.id)}
                >
                  <Icon name="close" size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>}

      {notice && (
        <div className="source-picker-notice" role="status" data-source-picker-notice="">
          <Icon name="info" size={14} />
          <span>{notice}</span>
          {onNoticeChange && (
            <button
              type="button"
              className="source-picker-notice-close"
              aria-label="Dismiss notice"
              onClick={() => onNoticeChange('')}
            >
              <Icon name="close" size={12} />
            </button>
          )}
        </div>
      )}

      {open && (
        <div className="source-picker-panel" role="region" aria-label={label}>
          {preloaded && selectedSources.length > 0 && !notice && (
            <p className="source-picker-review-note" role="status" data-source-picker-review="">
              Loaded from notebook for review. Adjust the source selection below or generate when ready.
            </p>
          )}
          <div className="source-picker-controls">
            <label className="source-picker-select-wrap" htmlFor={selectId}>
              <span>Notebook</span>
              <select
                id={selectId}
                value={resolvedNotebookId}
                disabled={disabled || lockedNotebook || uploading || !!linkingId || !!savingId || notebookSelectOptions.length === 0}
                onChange={event => handleNotebookSwitch(event.target.value)}
              >
                {notebookSelectOptions.map(nb => (
                  <option key={nb.id} value={nb.id}>
                    {nb.title}{nb.subject ? ' · ' + nb.subject : ''}
                  </option>
                ))}
              </select>
            </label>
            <div className="source-picker-actions">
              <input
                ref={fileInput}
                type="file"
                hidden
                accept=".pdf,.docx,.txt,.md"
                onChange={event => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void uploadFile(file);
                }}
              />
              <button
                type="button"
                className="sp-btn"
                disabled={disabled || uploading || !resolvedNotebookId}
                onClick={() => fileInput.current?.click()}
              >
                <Icon name="plus" size={13} />
                {uploading ? 'Uploading…' : 'Upload'}
              </button>
              <button
                type="button"
                className={"sp-btn" + (showReuse ? " active" : "")}
                disabled={disabled || !resolvedNotebookId}
                onClick={() => setShowReuse(v => !v)}
              >
                <Icon name="library" size={13} />
                Reuse from library
              </button>
              <button
                type="button"
                className="sp-btn"
                onClick={() =>
                  navigate(
                    resolvedNotebookId ? 'notebooks/' + encodeURIComponent(resolvedNotebookId) : 'notebooks',
                    resolvedNotebookId ? new URLSearchParams({ tab: 'sources' }) : undefined,
                  )
                }
              >
                Manage
              </button>
            </div>
          </div>

          {error && <p className="source-picker-error" role="alert">{error}</p>}

          {loading ? (
            <p className="source-picker-empty" role="status">Loading sources…</p>
          ) : notebookSources.length > 0 ? (
            <ul className="source-picker-list" aria-label="Notebook sources">
              {notebookSources.map(source => {
                const checked = selectedSourceIds.includes(source.id);
                const readySource = source.state === 'ready';
                const editing = editingId === source.id;
                return (
                  <li key={source.id} className={"source-picker-row" + (checked ? " selected" : "")}>
                    <div className="source-picker-row-main">
                      <label className="source-picker-check">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled || !readySource}
                          onChange={() => toggleSource(source.id)}
                        />
                        <span className="source-picker-filename">{source.filename}</span>
                      </label>
                      <div className="source-picker-row-meta">
                        {source.pageCount ? <span className="sp-tag">{source.pageCount}p</span> : null}
                        {source.state !== "ready" && <span className="sp-tag sp-tag-warn">{source.state}</span>}
                        {source.instructions && <span className="sp-tag sp-tag-accent" title={source.instructions}>Guided</span>}
                        <button
                          type="button"
                          className="sp-link"
                          disabled={disabled}
                          onClick={() => {
                            if (editing) setEditingId('');
                            else { setEditingId(source.id); setDraftInstructions(source.instructions); }
                          }}
                        >
                          {editing ? 'Close' : 'Instructions'}
                        </button>
                      </div>
                    </div>
                    {editing && (
                      <div className="source-picker-instructions">
                        <textarea
                          rows={2}
                          maxLength={4000}
                          placeholder="Per-notebook instructions for how to use this source…"
                          value={draftInstructions}
                          onChange={event => setDraftInstructions(event.target.value)}
                        />
                        <div className="source-picker-instructions-actions">
                          <button
                            type="button"
                            className="sp-btn sp-btn-primary"
                            disabled={savingId === source.id}
                            onClick={() => void saveInstructions(source)}
                          >
                            {savingId === source.id ? 'Saving…' : 'Save instructions'}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="source-picker-empty">No sources linked to this notebook yet. Upload a file or reuse one from your library.</p>
          )}

          {showReuse && (
            <div className="source-picker-reuse">
              <h5>Link existing library source</h5>
              {reusableSources.length > 0 ? (
                <ul className="source-picker-reuse-list">
                  {reusableSources.map(source => (
                    <li key={source.id}>
                      <span className="source-picker-filename">{source.filename}</span>
                      <button
                        type="button"
                        className="sp-btn"
                        disabled={linkingId === source.id}
                        onClick={() => void linkExistingSource(source)}
                      >
                        {linkingId === source.id ? 'Linking…' : 'Link to notebook'}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="source-picker-empty">All ready library sources are already linked to this notebook.</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
