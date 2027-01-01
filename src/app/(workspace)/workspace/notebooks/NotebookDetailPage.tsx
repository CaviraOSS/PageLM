'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { Icon } from '../../_components/Icon';
import ToolPage from '../../_components/ToolPage';
import SavedArtifactsPanel from '../../_components/SavedArtifactsPanel';
import {
  MAX_STUDIO_SCOPE_SOURCES,
  STUDIO_SOURCE_WORKFLOWS,
  buildStudioScopeQuery,
  parseNotebookTab,
  type NotebookTab,
  type StudioSourceWorkflowRoute,
} from '../../_components/routes';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import ConceptProgress from './ConceptProgress';
import {
  ApiClientError,
  apiRequest,
  citationHref,
  formatShortDate,
  jsonInit,
  type LibrarySource,
  type NotebookChatItem,
  type NotebookProgressResponse,
  type NotebookRecord,
  type NotebookSourceRecord,
} from '../../_components/workspace-api';

type TabKey = NotebookTab;
const TABS: { id: TabKey; label: string }[] = [
  { id: 'chats', label: 'Chats' },
  { id: 'sources', label: 'Sources' },
  { id: 'artifacts', label: 'Artifacts' },
  { id: 'progress', label: 'Progress' },
];

export default function NotebookDetailPage({ notebookId }: { notebookId: string }) {
  const { ready, notebooks, activeNotebookId, setActiveNotebookId, refreshNotebooks, navigate, chat, toast } = useWorkspace();
  const [tab, setTab] = useState<TabKey>('chats');
  const [notebook, setNotebook] = useState<NotebookRecord | null>(null);
  const [counts, setCounts] = useState({ chats: 0, sources: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const [chats, setChats] = useState<NotebookChatItem[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [moveTargets, setMoveTargets] = useState<Record<string, string>>({});
  const [movingChatId, setMovingChatId] = useState('');
  const [moveConflict, setMoveConflict] = useState<{ chat: NotebookChatItem; destId: string; message: string } | null>(null);

  const [sources, setSources] = useState<NotebookSourceRecord[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [library, setLibrary] = useState<LibrarySource[]>([]);
  const [showReuse, setShowReuse] = useState(false);
  const [editingSourceId, setEditingSourceId] = useState('');
  const [draftInstructions, setDraftInstructions] = useState('');
  const [busySourceId, setBusySourceId] = useState('');
  const [uploading, setUploading] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);

  const [progress, setProgress] = useState<NotebookProgressResponse | null>(null);
  const [progressLoading, setProgressLoading] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!ready || !notebookId) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ ok: true; notebook: NotebookRecord; chats: number; sources: number }>(
        '/api/v1/notebooks/' + encodeURIComponent(notebookId)
      );
      setNotebook(data.notebook);
      setCounts({ chats: data.chats, sources: data.sources });
      setDraftTitle(data.notebook.title);
      setDraftSubject(data.notebook.subject);
      if (!data.notebook.archivedAt) setActiveNotebookId(data.notebook.id);
    } catch (err) {
      setNotebook(null);
      setError(err instanceof Error ? err.message : 'Notebook not found.');
    } finally {
      setLoading(false);
    }
  }, [ready, notebookId, setActiveNotebookId]);

  const loadChats = useCallback(async () => {
    if (!ready || !notebookId) return;
    setChatsLoading(true);
    try {
      const data = await apiRequest<{ ok: true; items: NotebookChatItem[] }>(
        '/api/v1/notebooks/' + encodeURIComponent(notebookId) + '/chats?limit=100'
      );
      setChats(Array.isArray(data.items) ? data.items : []);
    } catch {} finally {
      setChatsLoading(false);
    }
  }, [ready, notebookId]);

  const loadSources = useCallback(async () => {
    if (!ready || !notebookId) return;
    setSourcesLoading(true);
    try {
      const data = await apiRequest<{ ok: true; items: NotebookSourceRecord[] }>(
        '/api/v1/notebooks/' + encodeURIComponent(notebookId) + '/sources?limit=100'
      );
      setSources(Array.isArray(data.items) ? data.items : []);
    } catch {} finally {
      setSourcesLoading(false);
    }
  }, [ready, notebookId]);

  const loadProgress = useCallback(async () => {
    if (!ready || !notebookId) return;
    setProgressLoading(true);
    try {
      const data = await apiRequest<NotebookProgressResponse>(
        '/api/v1/notebooks/' + encodeURIComponent(notebookId) + '/progress'
      );
      setProgress(data);
    } catch {} finally {
      setProgressLoading(false);
    }
  }, [ready, notebookId]);

  useEffect(() => {
    setSelectedSourceIds([]);
    if (typeof window === 'undefined') return;
    const syncTab = () => {
      const requested = parseNotebookTab(window.location.search);
      setTab(requested ?? 'chats');
    };
    syncTab();
    window.addEventListener('popstate', syncTab);
    return () => window.removeEventListener('popstate', syncTab);
  }, [notebookId]);

  const selectTab = useCallback((nextTab: TabKey) => {
    setTab(nextTab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextTab === 'chats') url.searchParams.delete('tab');
      else url.searchParams.set('tab', nextTab);
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }
  }, []);

  useEffect(() => { void loadDetail(); }, [loadDetail]);
  useEffect(() => {
    if (!notebook) return;
    if (tab === 'chats') void loadChats();
    else if (tab === 'sources') void loadSources();
    else if (tab === 'progress') void loadProgress();
  }, [notebook, tab, loadChats, loadSources, loadProgress]);

  useEffect(() => {
    if (!ready || !showReuse) return;
    void apiRequest<{ ok: true; items: LibrarySource[] }>('/api/v1/sources?state=ready&limit=100')
      .then(data => setLibrary(Array.isArray(data.items) ? data.items : []))
      .catch(() => {});
  }, [ready, showReuse]);

  const saveMetadata = async (event: FormEvent) => {
    event.preventDefault();
    if (!notebook || savingMeta) return;
    setSavingMeta(true);
    setError('');
    try {
      const res = await apiRequest<{ ok: true; notebook: NotebookRecord }>(
        '/api/v1/notebooks/' + encodeURIComponent(notebook.id),
        jsonInit({ title: draftTitle.trim(), subject: draftSubject.trim() }, 'PATCH')
      );
      setNotebook(res.notebook);
      setEditing(false);
      await refreshNotebooks();
      toast('Notebook updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update notebook.');
    } finally {
      setSavingMeta(false);
    }
  };

  const toggleArchive = async () => {
    if (!notebook || notebook.isDefault || archiving) return;
    setArchiving(true);
    setError('');
    try {
      const archived = !notebook.archivedAt;
      const res = await apiRequest<{ ok: true; notebook: NotebookRecord }>(
        '/api/v1/notebooks/' + encodeURIComponent(notebook.id),
        jsonInit({ archived }, 'PATCH')
      );
      setNotebook(res.notebook);
      await refreshNotebooks();
      toast(archived ? 'Notebook archived (read-only).' : 'Notebook restored.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update archive state.');
    } finally {
      setArchiving(false);
    }
  };

  const otherActiveNotebooks = notebooks.filter(nb => !nb.archivedAt && nb.id !== notebookId);

  const moveChat = async (item: NotebookChatItem, destId: string, linkMissing = false) => {
    if (!destId || movingChatId) return;
    setMovingChatId(item.id);
    setMoveConflict(null);
    setError('');
    try {
      if (linkMissing && item.sourceIds.length > 0) {
        for (const srcId of item.sourceIds) {
          await apiRequest(
            '/api/v1/notebooks/' + encodeURIComponent(destId) + '/sources/' + encodeURIComponent(srcId),
            jsonInit({ instructions: '' }, 'PUT')
          );
        }
      }
      await apiRequest(
        '/api/v1/notebooks/' + encodeURIComponent(destId) + '/chats/' + encodeURIComponent(item.id),
        { method: 'PATCH' }
      );
      setChats(prev => prev.filter(c => c.id !== item.id));
      setCounts(prev => ({ ...prev, chats: Math.max(0, prev.chats - 1) }));
      await refreshNotebooks();
      toast('Moved chat to ' + (notebooks.find(n => n.id === destId)?.title || 'notebook') + '.');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409 && item.sourceIds.length > 0 && !linkMissing) {
        setMoveConflict({ chat: item, destId, message: err.message });
      } else {
        setError(err instanceof Error ? err.message : 'Could not move chat.');
      }
    } finally {
      setMovingChatId('');
    }
  };

  const saveSourceInstructions = async (source: NotebookSourceRecord) => {
    if (!notebook) return;
    setBusySourceId(source.id);
    setError('');
    try {
      const res = await apiRequest<{ ok: true; source: NotebookSourceRecord }>(
        '/api/v1/notebooks/' + encodeURIComponent(notebook.id) + '/sources/' + encodeURIComponent(source.id),
        jsonInit({ instructions: draftInstructions, instructionsRev: source.instructionsRev }, 'PUT')
      );
      setSources(prev => prev.map(item => item.id === source.id ? res.source : item));
      setEditingSourceId('');
      toast('Per-notebook instructions saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save instructions.');
      if (err instanceof ApiClientError && err.code === 'stale_revision') void loadSources();
    } finally {
      setBusySourceId('');
    }
  };

  const unlinkSource = async (source: NotebookSourceRecord) => {
    if (!notebook) return;
    setBusySourceId(source.id);
    setError('');
    try {
      await apiRequest(
        '/api/v1/notebooks/' + encodeURIComponent(notebook.id) + '/sources/' + encodeURIComponent(source.id),
        { method: 'DELETE' }
      );
      setSources(prev => prev.filter(item => item.id !== source.id));
      setSelectedSourceIds(prev => prev.filter(id => id !== source.id));
      setCounts(prev => ({ ...prev, sources: Math.max(0, prev.sources - 1) }));
      await refreshNotebooks();
      toast('Unlinked "' + source.filename + '" from this notebook.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unlink source.');
    } finally {
      setBusySourceId('');
    }
  };

  const linkLibrarySource = async (source: LibrarySource) => {
    if (!notebook) return;
    setBusySourceId(source.id);
    setError('');
    try {
      const res = await apiRequest<{ ok: true; source: NotebookSourceRecord }>(
        '/api/v1/notebooks/' + encodeURIComponent(notebook.id) + '/sources/' + encodeURIComponent(source.id),
        jsonInit({ instructions: '' }, 'PUT')
      );
      setSources(prev => [res.source, ...prev.filter(item => item.id !== res.source.id)]);
      setCounts(prev => ({ ...prev, sources: prev.sources + 1 }));
      await refreshNotebooks();
      toast('Reused "' + source.filename + '" in this notebook.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link source.');
    } finally {
      setBusySourceId('');
    }
  };

  const uploadIntoNotebook = async (file: File) => {
    if (!notebook) return;
    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('notebookId', notebook.id);
      await apiRequest('/api/v1/sources', { method: 'POST', body: form });
      await loadSources();
      await loadDetail();
      await refreshNotebooks();
      toast('Uploaded "' + file.name + '".');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload file.');
    } finally {
      setUploading(false);
    }
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : TABS.length - 1;
    selectTab(TABS[(currentIndex + delta) % TABS.length].id);
  };

  const isArchived = Boolean(notebook?.archivedAt);
  useEffect(() => {
    if (isArchived) setSelectedSourceIds([]);
  }, [isArchived]);

  const linkedIds = new Set(sources.map(s => s.id));
  const reusable = library.filter(s => s.state === 'ready' && !linkedIds.has(s.id));
  const readySourceMap = new Map(
    isArchived ? [] : sources.filter(s => s.state === 'ready').map(s => [s.id, s] as const),
  );
  const selectedSources = selectedSourceIds
    .map(id => readySourceMap.get(id))
    .filter((item): item is NotebookSourceRecord => Boolean(item));
  const activeSelectedIds = selectedSources.map(s => s.id);

  const toggleSourceSelection = (source: NotebookSourceRecord) => {
    if (isArchived || source.state !== 'ready') return;
    if (activeSelectedIds.includes(source.id)) {
      setSelectedSourceIds(activeSelectedIds.filter(id => id !== source.id));
      return;
    }
    if (activeSelectedIds.length >= MAX_STUDIO_SCOPE_SOURCES) {
      toast(`Select up to ${MAX_STUDIO_SCOPE_SOURCES} sources at once.`);
      return;
    }
    setSelectedSourceIds([...activeSelectedIds, source.id]);
  };

  const openStudioWorkflow = (route: StudioSourceWorkflowRoute) => {
    if (!notebook || isArchived || activeSelectedIds.length === 0) return;
    setActiveNotebookId(notebook.id);
    navigate(route, buildStudioScopeQuery({ notebookId: notebook.id, sourceIds: activeSelectedIds }));
  };

  return (
    <ToolPage
      back={() => navigate('notebooks')}
      backTo={{ label: 'Notebooks', route: 'notebooks' }}
      title={notebook ? notebook.title : 'Notebook'}
      description={notebook ? (notebook.subject || (notebook.isDefault ? 'Default notebook' : 'Subject notebook')) + ' · ' + counts.chats + ' chats · ' + counts.sources + ' sources' : 'Loading notebook…'}
      actions={notebook ? (
        <div className="nb-head-actions">
          {!isArchived && (
            <button
              type="button"
              className="sp-btn sp-btn-primary"
              onClick={() => {
                setActiveNotebookId(notebook.id);
                chat.startDraft();
                navigate('learn');
              }}
            >
              <Icon name="learn" size={14} /> New chat here
            </button>
          )}
          {!isArchived && (
            <button type="button" className="sp-btn" onClick={() => setEditing(v => !v)}>
              {editing ? 'Cancel edit' : 'Rename'}
            </button>
          )}
          {!notebook.isDefault && (
            <button type="button" className="sp-btn" disabled={archiving} onClick={() => void toggleArchive()}>
              {archiving ? 'Updating…' : isArchived ? 'Restore' : 'Archive'}
            </button>
          )}
        </div>
      ) : undefined}
    >
      <div className="nb-shell" data-notebook-detail={notebookId}>
        {loading ? (
          <p className="artifact-muted" role="status">Loading notebook…</p>
        ) : !notebook ? (
          <div className="evidence-state evidence-unavailable" role="alert">
            <Icon name="info" size={20} />
            <h3>Notebook unavailable</h3>
            <p>{error || "This notebook could not be found."}</p>
            <button type="button" className="sp-btn sp-btn-primary" onClick={() => navigate("notebooks")}>All notebooks</button>
          </div>
        ) : (
          <>
            {isArchived && (
              <div className="nb-archived-banner" role="status">
                <Icon name="info" size={16} />
                <span>This notebook is archived and read-only. Restore it to rename, add chats, or edit sources and artifacts.</span>
              </div>
            )}

            {editing && !isArchived && (
              <form className="nb-create-card" onSubmit={event => void saveMetadata(event)}>
                <div className="nb-form-grid">
                  <label>
                    <span>Title</span>
                    <input type="text" required maxLength={120} value={draftTitle} onChange={event => setDraftTitle(event.target.value)} />
                  </label>
                  <label>
                    <span>Subject</span>
                    <input type="text" maxLength={80} value={draftSubject} onChange={event => setDraftSubject(event.target.value)} />
                  </label>
                </div>
                <div className="nb-form-actions">
                  <button type="submit" className="sp-btn sp-btn-primary" disabled={savingMeta}>{savingMeta ? "Saving…" : "Save"}</button>
                  <button type="button" className="sp-btn" onClick={() => setEditing(false)}>Cancel</button>
                </div>
              </form>
            )}

            {error && <p className="source-picker-error" role="alert">{error}</p>}

            <div className="nb-tabs" role="tablist" aria-label="Notebook sections">
              {TABS.map((entry, idx) => (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === entry.id}
                  className={"nb-tab" + (tab === entry.id ? " active" : "")}
                  data-nb-tab={entry.id}
                  onClick={() => selectTab(entry.id)}
                  onKeyDown={event => onTabKeyDown(event, idx)}
                >
                  {entry.label}
                </button>
              ))}
            </div>

            {tab === 'chats' && (
              <section className="nb-panel" role="tabpanel" aria-label="Notebook chats">
                {moveConflict && (
                  <div className="nb-conflict-banner" role="alert">
                    <div>
                      <strong>Sources required in destination</strong>
                      <p>{moveConflict.message}</p>
                    </div>
                    <button
                      type="button"
                      className="sp-btn sp-btn-primary"
                      onClick={() => void moveChat(moveConflict.chat, moveConflict.destId, true)}
                    >
                      Link sources & move
                    </button>
                  </div>
                )}
                {chatsLoading ? (
                  <p className="artifact-muted" role="status">Loading chats…</p>
                ) : chats.length === 0 ? (
                  <div className="artifact-empty">
                    <Icon name="learn" size={20} />
                    <p>No chats in this notebook yet.</p>
                  </div>
                ) : (
                  <ul className="nb-list">
                    {chats.map(item => {
                      const dest = moveTargets[item.id] ?? otherActiveNotebooks[0]?.id ?? '';
                      return (
                        <li key={item.id} className="nb-list-row" data-nb-chat={item.id}>
                          <button type="button" className="nb-row-main" onClick={() => navigate("learn/" + encodeURIComponent(item.id))}>
                            <strong>{item.title}</strong>
                            <span className="artifact-muted">
                              {formatShortDate(item.at)}
                              {item.sourceIds.length > 0 ? ' · ' + item.sourceIds.length + ' source' + (item.sourceIds.length === 1 ? '' : 's') : ''}
                            </span>
                          </button>
                          {!isArchived && otherActiveNotebooks.length > 0 && (
                            <div className="nb-move-controls">
                              <select
                                aria-label={"Move " + item.title + " to notebook"}
                                value={dest}
                                onChange={event => setMoveTargets(prev => ({ ...prev, [item.id]: event.target.value }))}
                              >
                                {otherActiveNotebooks.map(nb => (
                                  <option key={nb.id} value={nb.id}>{nb.title}</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="sp-btn"
                                disabled={!dest || movingChatId === item.id}
                                onClick={() => void moveChat(item, dest)}
                              >
                                {movingChatId === item.id ? 'Moving…' : 'Move'}
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}

            {tab === 'sources' && (
              <section className="nb-panel" role="tabpanel" aria-label="Notebook sources">
                {!isArchived && (
                  <div className="nb-sources-toolbar">
                    <input
                      ref={uploadRef}
                      type="file"
                      hidden
                      accept=".pdf,.docx,.txt,.md"
                      onChange={event => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (file) void uploadIntoNotebook(file);
                      }}
                    />
                    <button type="button" className="sp-btn sp-btn-primary" disabled={uploading} onClick={() => uploadRef.current?.click()}>
                      <Icon name="plus" size={14} /> {uploading ? "Uploading…" : "Upload source"}
                    </button>
                    <button type="button" className={"sp-btn" + (showReuse ? " active" : "")} onClick={() => setShowReuse(v => !v)}>
                      <Icon name="library" size={14} /> Reuse library source
                    </button>
                  </div>
                )}

                {showReuse && !isArchived && (
                  <div className="nb-reuse-card">
                    <h4>Reuse existing source from your library</h4>
                    {reusable.length > 0 ? (
                      <ul className="nb-list">
                        {reusable.map(src => (
                          <li key={src.id} className="nb-list-row">
                            <span className="nb-row-main"><strong>{src.filename}</strong><span className="artifact-muted">{src.pageCount ? src.pageCount + " pages" : "Text source"}</span></span>
                            <button
                              type="button"
                              className="sp-btn"
                              disabled={busySourceId === src.id}
                              onClick={() => void linkLibrarySource(src)}
                            >
                              {busySourceId === src.id ? 'Linking…' : 'Link to notebook'}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="artifact-muted">All ready sources in your library are already linked to this notebook.</p>
                    )}
                  </div>
                )}

                {!isArchived && !sourcesLoading && sources.length > 0 && (
                  <div
                    className={"nb-studio-bar" + (selectedSources.length > 0 ? " has-selection" : "")}
                    role="region"
                    aria-label="Open selected sources in Studio"
                    data-nb-studio-workflows=""
                  >
                    <div className="nb-studio-head">
                      <div className="nb-studio-copy">
                        <div className="nb-studio-title-row">
                          <strong>
                            {selectedSources.length > 0
                              ? `${selectedSources.length} ${selectedSources.length === 1 ? 'source' : 'sources'} selected for Studio`
                              : 'Open sources in Studio'}
                          </strong>
                          {selectedSources.length > 0 && (
                            <button
                              type="button"
                              className="sp-link"
                              onClick={() => setSelectedSourceIds([])}
                            >
                              Clear selection
                            </button>
                          )}
                        </div>
                        <p className="artifact-muted">
                          {selectedSources.length > 0
                            ? 'Opens the tool with this notebook and selection loaded for review. Nothing generates automatically.'
                            : readySourceMap.size > 0
                              ? `Select 1 to ${MAX_STUDIO_SCOPE_SOURCES} ready sources below to review them in SmartNotes, Mind map, or Flashcards.`
                              : 'Sources must finish processing before they can be opened in Studio.'}
                        </p>
                      </div>
                      <div className="nb-studio-actions">
                        {STUDIO_SOURCE_WORKFLOWS.map(workflow => (
                          <button
                            key={workflow.route}
                            type="button"
                            className={"sp-btn" + (selectedSources.length > 0 ? " sp-btn-primary" : "")}
                            data-nb-open-studio={workflow.route}
                            disabled={selectedSources.length === 0}
                            onClick={() => openStudioWorkflow(workflow.route)}
                          >
                            <Icon name={workflow.icon} size={14} /> {workflow.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {selectedSources.length > 0 && (
                      <div className="source-picker-chips" aria-label="Selected notebook sources">
                        {selectedSources.map((src, index) => (
                          <span key={src.id} className="source-picker-chip">
                            <span className="nb-chip-order">{index + 1}.</span>
                            <span className="source-picker-chip-name">{src.filename}</span>
                            <button
                              type="button"
                              aria-label={'Deselect ' + src.filename}
                              onClick={() => toggleSourceSelection(src)}
                            >
                              <Icon name="close" size={11} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {sourcesLoading ? (
                  <p className="artifact-muted" role="status">Loading sources…</p>
                ) : sources.length === 0 ? (
                  <div className="artifact-empty">
                    <Icon name="file" size={20} />
                    <p>No sources linked to this notebook yet.</p>
                  </div>
                ) : (
                  <ul className="nb-list">
                    {sources.map(src => {
                      const editingSrc = editingSourceId === src.id;
                      const readySrc = src.state === 'ready';
                      const checked = !isArchived && activeSelectedIds.includes(src.id);
                      return (
                        <li
                          key={src.id}
                          className={"nb-source-item" + (checked ? " selected" : "")}
                          data-nb-source={src.id}
                        >
                          <div className="nb-list-row">
                            {!isArchived && (
                              <label className="nb-source-check">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!readySrc}
                                  aria-label={'Select ' + src.filename}
                                  onChange={() => toggleSourceSelection(src)}
                                />
                              </label>
                            )}
                            <div className="nb-row-main">
                              <div className="nb-source-title-row">
                                <Link href={citationHref(src.id)} className="nb-source-link">{src.filename}</Link>
                                {src.state !== 'ready' && <span className="sp-tag sp-tag-warn">{src.state}</span>}
                                {src.instructions && <span className="sp-tag sp-tag-accent">Guided</span>}
                              </div>
                              <span className="artifact-muted">
                                {src.state}{src.pageCount ? ' · ' + src.pageCount + ' pages' : ''}
                                {src.instructions ? ' · Instructions: ' + src.instructions.slice(0, 80) : ''}
                              </span>
                            </div>
                            <div className="nb-row-actions">
                              <Link href={citationHref(src.id)} className="sp-btn">Read</Link>
                              {!isArchived && (
                                <>
                                  <button
                                    type="button"
                                    className="sp-btn"
                                    onClick={() => {
                                      if (editingSrc) setEditingSourceId('');
                                      else { setEditingSourceId(src.id); setDraftInstructions(src.instructions); }
                                    }}
                                  >
                                    {editingSrc ? 'Close' : 'Instructions'}
                                  </button>
                                  <button
                                    type="button"
                                    className="sp-btn sp-btn-danger"
                                    disabled={busySourceId === src.id}
                                    onClick={() => void unlinkSource(src)}
                                  >
                                    Unlink
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                          {editingSrc && !isArchived && (
                            <div className="source-picker-instructions">
                              <textarea
                                rows={3}
                                maxLength={4000}
                                placeholder="Instructions for how PageLM should use this source in this notebook…"
                                value={draftInstructions}
                                onChange={event => setDraftInstructions(event.target.value)}
                              />
                              <div className="source-picker-instructions-actions">
                                <button
                                  type="button"
                                  className="sp-btn sp-btn-primary"
                                  disabled={busySourceId === src.id}
                                  onClick={() => void saveSourceInstructions(src)}
                                >
                                  {busySourceId === src.id ? 'Saving…' : 'Save instructions'}
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}

            {tab === 'artifacts' && (
              <section className="nb-panel" role="tabpanel" aria-label="Notebook artifacts">
                <SavedArtifactsPanel notebookId={notebook.id} readOnly={isArchived} heading={notebook.title + ' artifacts'} />
              </section>
            )}

            {tab === 'progress' && (
              <section className="nb-panel" role="tabpanel" aria-label="Notebook progress">
                {progressLoading ? (
                  <p className="artifact-muted" role="status">Loading notebook progress…</p>
                ) : progress ? (
                  <div className="nb-progress" data-nb-progress="">
                    <div className="nb-stats-grid">
                      <div className="nb-stat-card"><span>Study events</span><strong>{progress.events}</strong></div>
                      <div className="nb-stat-card"><span>Scored accuracy</span><strong>{progress.scored.total ? `${Math.round(progress.scored.accuracy * 100)}%` : '—'}</strong></div>
                      <div className="nb-stat-card"><span>Daily streak</span><strong>{progress.activity.streak}d</strong></div>
                      <div className="nb-stat-card"><span>Today</span><strong>{progress.activity.today} / {progress.activity.goal}</strong></div>
                    </div>

                    {Object.keys(progress.byKind).length > 0 && (
                      <div className="nb-progress-block">
                        <h4>Activity by tool</h4>
                        <div className="artifact-settings-grid">
                          {Object.entries(progress.byKind).map(([kindName, count]) => (
                            <span key={kindName} className="sp-tag">{kindName}: {count}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {progress.mastery.length > 0 && (
                      <div className="nb-progress-block">
                        <h4>Topic mastery</h4>
                        <ul className="nb-mastery-list">
                          {progress.mastery.map(item => (
                            <li key={item.topic}>
                              <div className="nb-mastery-head"><strong>{item.topic}</strong><span>{Math.round(item.accuracy * 100)}% · {item.attempts} attempts</span></div>
                              <div className="nb-mastery-bar"><span style={{ width: `${Math.round(item.accuracy * 100)}%` }} /></div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <ConceptProgress
                      concepts={Array.isArray(progress.concepts) ? progress.concepts : []}
                      summary={progress.conceptSummary ?? { attempts: 0, concepts: 0, distinctItems: 0, truncated: false, attemptLimit: 100 }}
                      onOpenExam={isArchived ? undefined : () => navigate('exam')}
                    />

                    <div className="nb-progress-block">
                      <h4>Recent activity</h4>
                      {progress.recent.length > 0 ? (
                        <ul className="nb-list">
                          {progress.recent.slice(0, 12).map(ev => (
                            <li key={ev.id} className="nb-list-row">
                              <div className="nb-row-main">
                                <strong>{ev.topic || ev.kind}</strong>
                                <span className="artifact-muted">{ev.kind}{ev.detail ? " · " + ev.detail : ""}</span>
                              </div>
                              <span className="artifact-row-date">
                                {ev.score !== null && ev.total !== null ? ev.score + '/' + ev.total + ' · ' : ''}
                                {formatShortDate(ev.created)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="artifact-muted">Complete a quiz, exam, flashcard review, or Studio output in this notebook to track progress here.</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="artifact-muted">No progress recorded yet.</p>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </ToolPage>
  );
}
