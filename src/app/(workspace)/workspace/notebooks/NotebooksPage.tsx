'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArrowUpRight,
  BookOpen,
  LayoutGrid,
  List as ListIcon,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import {
  apiRequest,
  formatShortDate,
  jsonInit,
  type NotebookSummary,
} from '../../_components/workspace-api';
import { EmptyState } from '@/components/pagelm/empty-state';
import { ButtonGroup, ButtonGroupItem } from '@/components/pagelm/button-group';
import { Badge, IconTile, Meter, PageFrame, PageHeader, StatChip, accentStyle } from '@/components/pagelm/page-kit';
import './notebooks.css';

type ViewMode = 'grid' | 'list';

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
  const [view, setView] = useState<ViewMode>('grid');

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

  const accentPool = ['#fbbf24', '#f472b6', '#a78bfa', '#34d399', '#38bdf8', '#fb923c'];
  const accentFor = (id: string) => accentPool[Math.abs([...id].reduce((n, c) => n + c.charCodeAt(0), 0)) % accentPool.length];

  return (
    <PageFrame accent="amber" className="nb-page">
      <div data-notebooks-page="" className="nb-surface">
        <PageHeader
          kicker="Workspace · Notebooks"
          title="Notebooks"
          lede="A notebook keeps one subject’s chats, sources and study artifacts together."
          actions={
            <>
              <label className="nb-search">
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
                className="pl-btn pl-btn--solid"
                onClick={() => { setShowCreate(v => !v); setCreateError(''); }}
              >
                {showCreate ? <X size={14} /> : <Plus size={14} />}
                {showCreate ? 'Cancel' : 'New notebook'}
              </button>
            </>
          }
        >
          <div className="nb-stats">
            <StatChip label="notebooks" value={items.length} accent="amber" />
            <StatChip label="archived" value={items.filter(nb => nb.archivedAt).length} accent="rose" />
            <StatChip label="active chats" value={items.reduce((n, nb) => n + nb.chats, 0)} accent="emerald" />
          </div>
        </PageHeader>

        {showCreate && (
          <form className="nb-create" onSubmit={e => void createNotebook(e)}>
            <div className="nb-create__title">
              <Plus size={14} strokeWidth={1.8} aria-hidden="true" /> New notebook
            </div>
            <div className="nb-create__row">
              <label className="nb-field">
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
              <label className="nb-field">
                <span>Subject</span>
                <input
                  type="text"
                  maxLength={80}
                  placeholder="e.g. Chemistry · Spring Term"
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                />
              </label>
            </div>
            {createError && <p className="nb-error" role="alert">{createError}</p>}
            <div className="nb-create__actions">
              <button type="submit" className="pl-btn pl-btn--solid" disabled={creating}>
                {creating ? 'Creating…' : 'Create notebook'}
              </button>
              <button type="button" className="pl-btn pl-btn--ghost" onClick={() => { setShowCreate(false); setCreateError(''); }}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="nb-bar">
          <p className="nb-bar__count">
            {loading ? 'Loading notebooks…' : `${visible.length} notebook${visible.length === 1 ? '' : 's'}`}
          </p>
          <div className="nb-bar__tools">
            <label className="nb-archive-toggle">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={e => setIncludeArchived(e.target.checked)}
              />
              <span>Include archived</span>
            </label>
            <ButtonGroup label="Notebooks layout" className="pl-bgroup--accent nb-viewgroup">
              <ButtonGroupItem active={view === 'grid'} onClick={() => setView('grid')}>
                <LayoutGrid size={13} strokeWidth={1.7} aria-hidden="true" /> Cards
              </ButtonGroupItem>
              <ButtonGroupItem active={view === 'list'} onClick={() => setView('list')}>
                <ListIcon size={13} strokeWidth={1.7} aria-hidden="true" /> List
              </ButtonGroupItem>
            </ButtonGroup>
          </div>
        </div>

        {error && <p className="nb-error" role="alert">{error}</p>}

        {loading ? null : visible.length === 0 ? (
          <EmptyState
            icon={<BookOpen size={18} strokeWidth={1.6} />}
            title={query ? `No notebooks match “${query}”` : 'No notebooks yet'}
            description={query
              ? 'Try a different search, or clear the filter to see every notebook.'
              : 'Create a notebook to group the sources and conversations for one subject.'}
            action={!query ? (
              <button type="button" className="pl-btn pl-btn--solid" onClick={() => setShowCreate(true)}>
                <Plus size={14} /> New notebook
              </button>
            ) : undefined}
          />
        ) : view === 'grid' ? (
          <ul className="nb-grid" aria-label="Notebooks">
            {visible.map(nb => {
              const active = nb.id === activeNotebookId;
              const accent = accentFor(nb.id);
              return (
                <li
                  key={nb.id}
                  className={`nb-tile${active ? ' is-active' : ''}${nb.archivedAt ? ' is-archived' : ''}`}
                  style={accentStyle(accent)}
                >
                  <button
                    type="button"
                    className="nb-tile__open"
                    onClick={() => navigate('notebooks/' + encodeURIComponent(nb.id))}
                  >
                    <span className="nb-tile__top">
                      <IconTile accent={accent}><BookOpen size={16} strokeWidth={1.6} /></IconTile>
                      <span className="nb-tile__chips">
                        {nb.isDefault && <Badge accent={accent} tone="outline">Default</Badge>}
                        {active && <Badge accent={accent} tone="solid">Active</Badge>}
                        {nb.archivedAt && <Badge accent="#fb7185" tone="soft">Archived</Badge>}
                      </span>
                      <ArrowUpRight className="nb-tile__go" size={15} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <strong className="nb-tile__title">{nb.title}</strong>
                    <span className="nb-tile__subject">{nb.subject || 'No subject'}</span>
                    <span className="nb-tile__meta">
                      {notebookMeta(nb)} · Updated {formatShortDate(nb.updatedAt)}
                    </span>
                    <Meter
                      value={nb.chats + nb.sources}
                      max={Math.max(nb.chats + nb.sources, 1) + 6}
                      accent={accent}
                      label={`${nb.title} activity`}
                    />
                  </button>
                  {!nb.isDefault && (
                    <button
                      type="button"
                      className="nb-tile__archive"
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
          </ul>
        ) : (
          <ul className="nb-rows" aria-label="Notebooks">
            {visible.map(nb => {
              const active = nb.id === activeNotebookId;
              const accent = accentFor(nb.id);
              return (
                <li key={nb.id} className={`nb-row${active ? ' is-active' : ''}${nb.archivedAt ? ' is-archived' : ''}`} style={accentStyle(accent)}>
                  <button
                    type="button"
                    className="nb-row__open"
                    onClick={() => navigate('notebooks/' + encodeURIComponent(nb.id))}
                  >
                    <IconTile accent={accent} size="sm"><BookOpen size={15} strokeWidth={1.6} /></IconTile>
                    <span className="nb-row__copy">
                      <strong>{nb.title}</strong>
                      <span>{nb.subject || 'No subject'} · {notebookMeta(nb)}</span>
                    </span>
                    <span className="nb-row__chips">
                      {nb.isDefault && <Badge accent={accent} tone="outline">Default</Badge>}
                      {active && <Badge accent={accent} tone="solid">Active</Badge>}
                      {nb.archivedAt && <Badge accent="#fb7185">Archived</Badge>}
                    </span>
                    <span className="nb-row__date">{formatShortDate(nb.updatedAt)}</span>
                    <ArrowUpRight size={15} strokeWidth={1.7} aria-hidden="true" />
                  </button>
                  {!nb.isDefault && (
                    <button
                      type="button"
                      className="nb-row__archive"
                      disabled={togglingId === nb.id}
                      onClick={() => void toggleArchive(nb)}
                      aria-label={nb.archivedAt ? `Restore ${nb.title}` : `Archive ${nb.title}`}
                    >
                      {nb.archivedAt ? <RotateCcw size={13} strokeWidth={1.7} /> : <Archive size={13} strokeWidth={1.7} />}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </PageFrame>
  );
}
