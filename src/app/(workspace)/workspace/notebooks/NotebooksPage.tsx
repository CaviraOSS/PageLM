'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Archive, ArrowUpRight, BookOpen, Plus, RotateCcw, Search, X } from 'lucide-react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import {
  apiRequest,
  formatShortDate,
  jsonInit,
  type NotebookSummary,
} from '../../_components/workspace-api';
import { EmptyState } from '@/components/pagelm/empty-state';
import { SharedLayoutBg } from '../../_components/ui-kit/components/motion/shared-layout-bg';
import './notebooks.css';

function notebookMeta(nb: NotebookSummary): string {
  const chats = `${nb.chats} chat${nb.chats === 1 ? '' : 's'}`;
  const sources = `${nb.sources} source${nb.sources === 1 ? '' : 's'}`;
  return `${chats} · ${sources}`;
}

export default function NotebooksPage() {
  const { ready, activeNotebookId, setActiveNotebookId, refreshNotebooks, navigate, toast } = useWorkspace();

  const [items, setItems] = useState<NotebookSummary[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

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

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(nb => `${nb.title} ${nb.subject || ''}`.toLowerCase().includes(needle));
  }, [items, query]);

  const createNotebook = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) { setCreateError('Enter a notebook title.'); return; }
    setCreating(true);
    setCreateError('');
    try {
      const res = await apiRequest<{ ok: true; notebook: NotebookSummary }>(
        '/api/v1/notebooks',
        jsonInit({ title: cleanTitle, subject: subject.trim() || cleanTitle }, 'POST'),
      );
      setTitle('');
      setSubject('');
      setShowCreate(false);
      setActiveNotebookId(res.notebook.id);
      await Promise.all([load(), refreshNotebooks()]);
      toast('Created notebook "' + res.notebook.title + '".');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create notebook.');
    } finally {
      setCreating(false);
    }
  };

  const toggleArchive = async (nb: NotebookSummary) => {
    if (nb.isDefault || togglingId) return;
    setTogglingId(nb.id);
    try {
      const archived = !nb.archivedAt;
      await apiRequest('/api/v1/notebooks/' + encodeURIComponent(nb.id), jsonInit({ archived }, 'PATCH'));
      await Promise.all([load(), refreshNotebooks()]);
      toast(archived ? 'Archived "' + nb.title + '".' : 'Restored "' + nb.title + '".');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update notebook.');
    } finally {
      setTogglingId('');
    }
  };

  return (
    <section className="nx pagelm-ui" aria-label="Notebooks">
      <div data-notebooks-page="" className="nx__inner">
        <header className="nx__bar">
          <h1 className="nx__title">Notebooks</h1>
          <span className="nx__count">{loading ? '…' : items.length}</span>
          <span className="nx__spacer" aria-hidden="true" />
          <label className="nx__search">
            <Search size={14} strokeWidth={1.7} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search notebooks"
              aria-label="Search notebooks"
              spellCheck={false}
            />
            {query && (
              <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>
                <X size={13} />
              </button>
            )}
          </label>
          <button
            type="button"
            className="nx__primary"
            onClick={() => { setShowCreate(v => !v); setCreateError(''); }}
            aria-expanded={showCreate}
          >
            {showCreate ? <X size={14} /> : <Plus size={14} />}
            {showCreate ? 'Cancel' : 'New notebook'}
          </button>
        </header>

        {showCreate && (
          <form className="nx__create" onSubmit={e => void createNotebook(e)}>
            <label className="nx__field">
              <span>Title</span>
              <input
                type="text"
                required
                maxLength={120}
                placeholder="e.g. Organic Chemistry"
                value={title}
                onChange={e => setTitle(e.target.value)}
                autoFocus
              />
            </label>
            <label className="nx__field">
              <span>Subject</span>
              <input
                type="text"
                maxLength={80}
                placeholder="e.g. Chemistry · Spring Term"
                value={subject}
                onChange={e => setSubject(e.target.value)}
              />
            </label>
            <button type="submit" className="nx__primary" disabled={creating}>
              {creating ? 'Creating…' : 'Create notebook'}
            </button>
          </form>
        )}
        {createError && <p className="nx__error" role="alert">{createError}</p>}

        <div className="nx__tools">
          <p className="nx__hint">A notebook gathers the sources and conversations for one subject.</p>
          <label className="nx__archived-toggle">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={e => setIncludeArchived(e.target.checked)}
            />
            <span>Include archived</span>
          </label>
        </div>

        {error && <p className="nx__error" role="alert">{error}</p>}

        {loading ? null : visible.length === 0 ? (
          <EmptyState
            icon={<BookOpen size={18} strokeWidth={1.6} />}
            title={query ? `No notebooks match “${query}”` : 'No notebooks yet'}
            description={query
              ? 'Try a different search, or clear the filter to see every notebook.'
              : 'Create a notebook to group the sources and conversations for one subject.'}
            action={!query ? (
              <button type="button" className="nx__primary" onClick={() => setShowCreate(true)}>
                <Plus size={14} /> New notebook
              </button>
            ) : undefined}
          />
        ) : (
          <SharedLayoutBg as="ul" className="nx__list" inset={0} pillClassName="nx__pill" pillContainerClassName="inset-y-0" aria-label="Notebooks">
            {visible.map(nb => {
              const active = nb.id === activeNotebookId;
              return (
                <li key={nb.id} className={`nx__item${active ? ' is-active' : ''}${nb.archivedAt ? ' is-archived' : ''}`}>
                  <button
                    type="button"
                    className="nx__row"
                    onClick={() => navigate('notebooks/' + encodeURIComponent(nb.id))}
                  >
                    <span className="nx__name">{nb.title}</span>
                    <span className="nx__subject">{nb.subject || 'No subject'}</span>
                    <span className="nx__meta">{notebookMeta(nb)}</span>
                    {nb.isDefault && <span className="nx__flag">Default</span>}
                    {active && <span className="nx__flag nx__flag--active">In use</span>}
                    {nb.archivedAt && <span className="nx__flag nx__flag--archived">Archived</span>}
                    <span className="nx__date">{formatShortDate(nb.updatedAt)}</span>
                    <ArrowUpRight size={15} strokeWidth={1.7} aria-hidden="true" className="nx__go" />
                  </button>
                  {!nb.isDefault && (
                    <button
                      type="button"
                      className="nx__archive"
                      disabled={togglingId === nb.id}
                      onClick={() => void toggleArchive(nb)}
                      aria-label={nb.archivedAt ? `Restore ${nb.title}` : `Archive ${nb.title}`}
                      title={nb.archivedAt ? 'Restore notebook' : 'Archive notebook'}
                    >
                      {nb.archivedAt ? <RotateCcw size={13} strokeWidth={1.7} /> : <Archive size={13} strokeWidth={1.7} />}
                    </button>
                  )}
                </li>
              );
            })}
          </SharedLayoutBg>
        )}
      </div>
    </section>
  );
}
