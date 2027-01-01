'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Icon } from '../../_components/Icon';
import ToolPage from '../../_components/ToolPage';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { TiltCard } from '../chat/_beui/components/motion/tilt-card';
import { Badge } from '../_studio/shadcn/ui/badge';
import { AnimatedNumber } from '../chat/_orbui/components/animated-number';
import { AgentStateOrb } from '../chat/_orbui/components/agent-state-orb';
import { StatusPill } from '../chat/_orbui/components/status-pill';
import { ThinkingSphere } from '../chat/_orbui/components/thinking-sphere';
import '../chat/orbui.css';
import './notebooks.css';
import {
  apiRequest,
  formatShortDate,
  jsonInit,
  type NotebookSummary,
} from '../../_components/workspace-api';

export default function NotebooksPage() {
  const { ready, activeNotebookId, setActiveNotebookId, refreshNotebooks, navigate, toast } = useWorkspace();
  const [items, setItems] = useState<NotebookSummary[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [togglingId, setTogglingId] = useState('');

  const load = useCallback(async () => {
    if (!ready) return;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (includeArchived) params.set('includeArchived', 'true');
      const data = await apiRequest<{ ok: true; items: NotebookSummary[] }>('/api/v1/notebooks?' + params.toString());
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load notebooks.');
    } finally {
      setLoading(false);
    }
  }, [ready, includeArchived]);

  useEffect(() => {
    void load();
  }, [load]);

  const createNotebook = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    const cleanTitle = title.trim();
    const cleanSubject = subject.trim();
    if (!cleanTitle) { setCreateError('Enter a notebook title.'); return; }
    setCreating(true);
    setCreateError('');
    try {
      const res = await apiRequest<{ ok: true; notebook: NotebookSummary; chats: number; sources: number }>(
        '/api/v1/notebooks',
        jsonInit({ title: cleanTitle, subject: cleanSubject || cleanTitle }, 'POST')
      );
      setTitle('');
      setSubject('');
      setShowCreate(false);
      setActiveNotebookId(res.notebook.id);
      await refreshNotebooks();
      await load();
      toast('Created notebook "' + res.notebook.title + '".');
      navigate('notebooks/' + encodeURIComponent(res.notebook.id));
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create notebook.');
    } finally {
      setCreating(false);
    }
  };

  const toggleArchive = async (nb: NotebookSummary) => {
    if (nb.isDefault || togglingId) return;
    setTogglingId(nb.id);
    setError('');
    try {
      const archived = !nb.archivedAt;
      await apiRequest('/api/v1/notebooks/' + encodeURIComponent(nb.id), jsonInit({ archived }, 'PATCH'));
      await refreshNotebooks();
      await load();
      toast(archived ? 'Archived "' + nb.title + '".' : 'Restored "' + nb.title + '".');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update notebook.');
    } finally {
      setTogglingId('');
    }
  };

  return (
    <ToolPage
      back={() => navigate('learn')}
      backTo={{ label: 'Chat', route: 'learn' }}
      title="Notebooks"
      description="Organize chats, reusable sources, saved artifacts, and study progress by subject."
      actions={
        <div className="nb-head-actions">
          <label className="nb-archive-toggle">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={event => setIncludeArchived(event.target.checked)}
            />
            <span>Show archived</span>
          </label>
          <button type="button" className="sp-btn sp-btn-primary" onClick={() => setShowCreate(v => !v)}>
            <Icon name="plus" size={14} /> New notebook
          </button>
        </div>
      }
    >
      <div className="nb-shell" data-notebooks-page="">
        {showCreate && (
          <form className="nb-create-card" onSubmit={event => void createNotebook(event)}>
            <h3>New subject notebook</h3>
            <div className="nb-form-grid">
              <label>
                <span>Title</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="e.g. Organic Chemistry"
                  value={title}
                  onChange={event => setTitle(event.target.value)}
                />
              </label>
              <label>
                <span>Subject</span>
                <input
                  type="text"
                  maxLength={80}
                  placeholder="e.g. Chemistry"
                  value={subject}
                  onChange={event => setSubject(event.target.value)}
                />
              </label>
            </div>
            {createError && <p className="source-picker-error" role="alert">{createError}</p>}
            <div className="nb-form-actions">
              <button type="submit" className="sp-btn sp-btn-primary" disabled={creating}>
                {creating ? 'Creating…' : 'Create notebook'}
              </button>
              <button type="button" className="sp-btn" onClick={() => setShowCreate(false)}>Cancel</button>
            </div>
          </form>
        )}

        {error && <p className="source-picker-error" role="alert">{error}</p>}

        {loading ? (
          <div className="nb-state pagelm-orbui" role="status">
            <StatusPill size="sm" icon={<ThinkingSphere size={24} />} label="Loading notebooks" active />
          </div>
        ) : items.length === 0 ? (
          <div className="artifact-empty nb-empty pagelm-orbui">
            <span className="nb-empty-orb" aria-hidden="true"><AgentStateOrb action="working" size={52} /></span>
            <Icon name="book" size={22} />
            <p>No notebooks found.</p>
          </div>
        ) : (
          <div className="nb-grid pagelm-beui">
            {items.map(nb => {
              const isActive = nb.id === activeNotebookId;
              const isArchived = Boolean(nb.archivedAt);
              return (
                <TiltCard key={nb.id} className="nb-tilt" max={6} glare={false}>
                <article className={"nb-card" + (isActive ? " active" : "") + (isArchived ? " archived" : "")} data-notebook-card={nb.id}>
                  <div className="nb-card-top">
                    <div className="nb-badges">
                      {nb.isDefault && <Badge variant="outline" className="nb-badge nb-badge-accent">Default</Badge>}
                      {!nb.isDefault && nb.subject && <Badge variant="outline" className="nb-badge">{nb.subject}</Badge>}
                      {isActive && !isArchived && <Badge variant="outline" className="nb-badge nb-badge-good">Active</Badge>}
                      {isArchived && <Badge variant="outline" className="nb-badge nb-badge-warn">Archived</Badge>}
                    </div>
                    <span className="artifact-row-date">{formatShortDate(nb.updatedAt)}</span>
                  </div>
                  <h3 className="nb-card-title">
                    <button
                      type="button"
                      className="nb-title-btn"
                      onClick={() => navigate('notebooks/' + encodeURIComponent(nb.id))}
                    >
                      {nb.title}
                    </button>
                  </h3>
                  <p className="nb-card-counts">
                    <span className="pagelm-orbui nb-count"><AnimatedNumber value={nb.chats} /></span> chat{nb.chats === 1 ? '' : 's'} · <span className="pagelm-orbui nb-count"><AnimatedNumber value={nb.sources} /></span> source{nb.sources === 1 ? '' : 's'}
                  </p>
                  <div className="nb-card-actions">
                    <button
                      type="button"
                      className="sp-btn sp-btn-primary"
                      onClick={() => navigate('notebooks/' + encodeURIComponent(nb.id))}
                    >
                      Open
                    </button>
                    {!isArchived && !isActive && (
                      <button
                        type="button"
                        className="sp-btn"
                        onClick={() => {
                          setActiveNotebookId(nb.id);
                          toast('Active notebook set to "' + nb.title + '".');
                        }}
                      >
                        Set active
                      </button>
                    )}
                    {!nb.isDefault && (
                      <button
                        type="button"
                        className="sp-btn"
                        disabled={togglingId === nb.id}
                        onClick={() => void toggleArchive(nb)}
                      >
                        {togglingId === nb.id ? 'Updating…' : isArchived ? 'Restore' : 'Archive'}
                      </button>
                    )}
                  </div>
                </article>
                </TiltCard>
              );
            })}
          </div>
        )}
      </div>
    </ToolPage>
  );
}
