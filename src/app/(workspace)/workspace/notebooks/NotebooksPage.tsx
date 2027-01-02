'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  LayoutGrid,
  Library,
  List as ListIcon,
  Plus,
  Search,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import ToolPage from '../../_components/ToolPage';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { Bookshelf, type BookshelfBook } from '../../_components/ui-kit/components/motion/bookshelf';
import { FollowCursorLabel, FollowCursorLabelTarget } from '@/components/pagelm/follow-cursor-label';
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

type ViewMode = 'shelf' | 'grid' | 'list';

// Curated dark-adapted linen/cloth cover tones so every real PageLM notebook
// carries a distinctive spine on the AMOLED shelf (never sample books).
const BOOK_CLOTH_PALETTE: ReadonlyArray<{ bg: string; text: string }> = [
  { bg: '#23332b', text: '#e9efe9' }, // deep moss
  { bg: '#222d42', text: '#e8eefc' }, // midnight slate
  { bg: '#472429', text: '#f6e7e9' }, // oxblood linen
  { bg: '#47361d', text: '#f5ecd9' }, // warm ochre
  { bg: '#2f2645', text: '#ece7fa' }, // dusk plum
  { bg: '#1e3840', text: '#e2f1f5' }, // sea glass dark
  { bg: '#452b20', text: '#f4e8e1' }, // kiln umber
  { bg: '#282a33', text: '#ededf3' }, // charcoal graphite
];

function hashNotebookId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function bookClothFor(nb: NotebookSummary): { bg: string; text: string } {
  if (nb.archivedAt) return { bg: '#1c1d22', text: '#a3a3ae' };
  const idx = hashNotebookId(nb.id) % BOOK_CLOTH_PALETTE.length;
  return BOOK_CLOTH_PALETTE[idx];
}

function bookThicknessFor(nb: NotebookSummary): number {
  const weight = (nb.sources || 0) * 4 + (nb.chats || 0) * 2;
  return Math.max(38, Math.min(62, 38 + weight));
}

const VIEW_TABS: ReadonlyArray<{ id: ViewMode; label: string; Icon: typeof Library }> = [
  { id: 'shelf', label: 'Bookshelf', Icon: Library },
  { id: 'grid', label: 'Covers', Icon: LayoutGrid },
  { id: 'list', label: 'List', Icon: ListIcon },
];

export default function NotebooksPage() {
  const { ready, activeNotebookId, setActiveNotebookId, refreshNotebooks, navigate, toast } = useWorkspace();
  const reduced = useReducedMotion();

  const [items, setItems] = useState<NotebookSummary[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('shelf');
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [shelfSound, setShelfSound] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [togglingId, setTogglingId] = useState('');

  // Prefer compact List on very narrow viewports initially, while still letting users switch freely
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 520) {
      setViewMode('list');
    }
  }, []);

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

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(nb =>
      `${nb.title} ${nb.subject || ''}`.toLowerCase().includes(needle),
    );
  }, [items, query]);

  // Keep a valid book pulled forward on the shelf when data loads or filters change
  useEffect(() => {
    if (visible.length === 0) {
      setSelectedBookId(null);
      return;
    }
    if (selectedBookId && visible.some(nb => nb.id === selectedBookId)) return;
    const preferred =
      visible.find(nb => nb.id === activeNotebookId) ?? visible[0];
    setSelectedBookId(preferred.id);
  }, [visible, selectedBookId, activeNotebookId]);

  const books: BookshelfBook[] = useMemo(
    () =>
      visible.map(nb => {
        const cloth = bookClothFor(nb);
        const sourceText = `${nb.sources} source${nb.sources === 1 ? '' : 's'}`;
        const authorLine = nb.subject ? `${nb.subject} · ${sourceText}` : sourceText;
        return {
          id: nb.id,
          title: nb.title,
          author: authorLine,
          color: cloth.bg,
          textColor: cloth.text,
          thickness: bookThicknessFor(nb),
        };
      }),
    [visible],
  );

  const selectedNotebook = useMemo(
    () => visible.find(nb => nb.id === selectedBookId) ?? visible[0] ?? null,
    [visible, selectedBookId],
  );

  const openNotebook = useCallback(
    (nb: NotebookSummary) => {
      navigate('notebooks/' + encodeURIComponent(nb.id));
    },
    [navigate],
  );

  const createNotebook = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    const cleanTitle = title.trim();
    const cleanSubject = subject.trim();
    if (!cleanTitle) {
      setCreateError('Enter a notebook title.');
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      const res = await apiRequest<{ ok: true; notebook: NotebookSummary; chats: number; sources: number }>(
        '/api/v1/notebooks',
        jsonInit({ title: cleanTitle, subject: cleanSubject || cleanTitle }, 'POST'),
      );
      setTitle('');
      setSubject('');
      setShowCreate(false);
      setActiveNotebookId(res.notebook.id);
      setSelectedBookId(res.notebook.id);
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
      await apiRequest(
        '/api/v1/notebooks/' + encodeURIComponent(nb.id),
        jsonInit({ archived }, 'PATCH'),
      );
      await Promise.all([load(), refreshNotebooks()]);
      toast(archived ? 'Archived "' + nb.title + '".' : 'Restored "' + nb.title + '".');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update notebook.');
    } finally {
      setTogglingId('');
    }
  };

  const handleShelfKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' && selectedNotebook) {
      const target = e.target as HTMLElement | null;
      // Avoid double-triggering if focus is already on an action button
      if (target && target.closest('.nb-folio-actions')) return;
      if (target && target.getAttribute('aria-pressed') === 'true') {
        e.preventDefault();
        openNotebook(selectedNotebook);
      }
    }
  };

  return (
    <ToolPage
      back={() => navigate('learn')}
      title="Notebooks"
      description="Organize chats, sources, and saved study artifacts into focused subject notebooks."
      actions={
        <div className="nb-toolbar-actions">
          <label className="nb-search-field">
            <Search size={14} strokeWidth={1.7} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Filter notebooks"
              aria-label="Filter notebooks"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                className="nb-search-clear"
                aria-label="Clear filter"
                onClick={() => setQuery('')}
              >
                <X size={13} />
              </button>
            )}
          </label>

          <div
            className="nb-jelly-tabs"
            role="tablist"
            aria-label="Notebooks layout"
          >
            {VIEW_TABS.map(tab => {
              const active = viewMode === tab.id;
              const TabIcon = tab.Icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-nb-view={tab.id}
                  className={`nb-jelly-tab${active ? ' is-active' : ''}`}
                  onClick={() => setViewMode(tab.id)}
                >
                  {active && (
                    <motion.span
                      layoutId="pagelm-nb-jelly-pill"
                      className="nb-jelly-pill"
                      transition={
                        reduced
                          ? { duration: 0.08 }
                          : { type: 'spring', stiffness: 420, damping: 26, mass: 0.85 }
                      }
                    />
                  )}
                  <TabIcon size={13} strokeWidth={1.8} aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <label className="nb-archive-toggle">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={e => setIncludeArchived(e.target.checked)}
            />
            <span>Archived</span>
          </label>

          <button
            type="button"
            className="sp-btn sp-btn-primary"
            onClick={() => {
              setShowCreate(v => !v);
              setCreateError('');
            }}
          >
            <Plus size={14} strokeWidth={2} aria-hidden="true" />
            <span>{showCreate ? 'Close' : 'New notebook'}</span>
          </button>
        </div>
      }
    >
      <FollowCursorLabel>
        <div className="nb-shell" data-notebooks-page="">
          {showCreate && (
            <form className="nb-create-card" onSubmit={e => void createNotebook(e)}>
              <div className="nb-form-grid">
                <label>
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
                <label>
                  <span>Subject (optional)</span>
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="e.g. Chemistry · Spring Term"
                    value={subject}
                    onChange={e => setSubject(e.target.value)}
                  />
                </label>
              </div>
              {createError && (
                <p className="source-picker-error" role="alert">
                  {createError}
                </p>
              )}
              <div className="nb-form-actions">
                <button type="submit" className="sp-btn sp-btn-primary" disabled={creating}>
                  {creating ? 'Creating…' : 'Create notebook'}
                </button>
                <button
                  type="button"
                  className="sp-btn"
                  onClick={() => {
                    setShowCreate(false);
                    setCreateError('');
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {error && (
            <p className="source-picker-error" role="alert">
              {error}
            </p>
          )}

          {loading ? (
            <div className="nb-state pagelm-orbui" role="status">
              <StatusPill size="sm" icon={<ThinkingSphere size={24} />} label="Loading notebooks" active />
            </div>
          ) : visible.length === 0 ? (
            <div className="artifact-empty pagelm-orbui">
              <span className="nb-empty-orb">
                <AgentStateOrb action={query ? 'searching' : 'working'} size={46} />
              </span>
              <p>
                {query
                  ? `No notebooks match “${query}”.`
                  : 'No notebooks yet. Create one to keep a subject’s chats and sources together.'}
              </p>
              {query && (
                <button type="button" className="sp-btn" onClick={() => setQuery('')}>
                  Clear filter
                </button>
              )}
            </div>
          ) : viewMode === 'shelf' ? (
            <div className="nb-shelf-stage" onKeyDown={handleShelfKeyDown} data-nb-bookshelf="">
              <div className="nb-shelf-header">
                <span className="nb-shelf-meta">
                  <span className="pagelm-orbui nb-count">
                    <AnimatedNumber value={visible.length} />
                  </span>{' '}
                  notebook{visible.length === 1 ? '' : 's'} on shelf · Click a spine to pull it out, click cover or press Enter to open
                </span>
                <button
                  type="button"
                  className="nb-sound-btn"
                  aria-pressed={shelfSound}
                  title={shelfSound ? 'Mute shelf sound effects' : 'Enable subtle shelf sound effects'}
                  onClick={() => setShelfSound(v => !v)}
                >
                  {shelfSound ? <Volume2 size={13} /> : <VolumeX size={13} />}
                  <span>{shelfSound ? 'Sound on' : 'Muted'}</span>
                </button>
              </div>

              <FollowCursorLabelTarget
                label={selectedNotebook ? 'Preview' : 'Browse'}
                className="nb-bookshelf-canvas"
              >
                <Bookshelf
                  books={books}
                  value={selectedBookId}
                  onValueChange={nextId => {
                    if (nextId === null && selectedNotebook) {
                      // Clicking the already-pulled cover opens the notebook directly
                      openNotebook(selectedNotebook);
                      return;
                    }
                    setSelectedBookId(nextId);
                  }}
                  height={272}
                  gap={4}
                  openGap={22}
                  sound={shelfSound}
                  tilt={!reduced}
                  labels={{ label: 'PageLM notebooks bookshelf' }}
                />
              </FollowCursorLabelTarget>

              <AnimatePresence mode="wait" initial={false}>
                {selectedNotebook && (
                  <motion.div
                    key={selectedNotebook.id}
                    className="nb-folio-bar"
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                    transition={{ duration: reduced ? 0.1 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                    aria-live="polite"
                  >
                    <div className="nb-folio-main">
                      <FollowCursorLabelTarget label="Open">
                        <button
                          type="button"
                          className="nb-folio-swatch"
                          style={{
                            background: bookClothFor(selectedNotebook).bg,
                            color: bookClothFor(selectedNotebook).text,
                          }}
                          aria-label={`Open ${selectedNotebook.title}`}
                          onClick={() => openNotebook(selectedNotebook)}
                        >
                          <BookOpen size={17} strokeWidth={1.7} />
                        </button>
                      </FollowCursorLabelTarget>
                      <div className="nb-folio-copy">
                        <div className="nb-folio-title-row">
                          <h2 className="nb-folio-title">{selectedNotebook.title}</h2>
                          <div className="nb-badges">
                            {selectedNotebook.isDefault && (
                              <Badge variant="outline" className="nb-badge nb-badge-accent">
                                Default
                              </Badge>
                            )}
                            {!selectedNotebook.isDefault && selectedNotebook.subject && (
                              <Badge variant="outline" className="nb-badge">
                                {selectedNotebook.subject}
                              </Badge>
                            )}
                            {selectedNotebook.id === activeNotebookId && !selectedNotebook.archivedAt && (
                              <Badge variant="outline" className="nb-badge nb-badge-good">
                                Active
                              </Badge>
                            )}
                            {selectedNotebook.archivedAt && (
                              <Badge variant="outline" className="nb-badge nb-badge-warn">
                                Archived
                              </Badge>
                            )}
                          </div>
                        </div>
                        <p className="nb-card-counts">
                          <span className="pagelm-orbui nb-count">
                            <AnimatedNumber value={selectedNotebook.chats} />
                          </span>{' '}
                          chat{selectedNotebook.chats === 1 ? '' : 's'} ·{' '}
                          <span className="pagelm-orbui nb-count">
                            <AnimatedNumber value={selectedNotebook.sources} />
                          </span>{' '}
                          source{selectedNotebook.sources === 1 ? '' : 's'} · Updated{' '}
                          {formatShortDate(selectedNotebook.updatedAt)}
                        </p>
                      </div>
                    </div>

                    <div className="nb-folio-actions">
                      <button
                        type="button"
                        className="sp-btn sp-btn-primary"
                        onClick={() => openNotebook(selectedNotebook)}
                      >
                        <span>Open notebook</span>
                        <ArrowUpRight size={14} aria-hidden="true" />
                      </button>
                      {!selectedNotebook.archivedAt && selectedNotebook.id !== activeNotebookId && (
                        <button
                          type="button"
                          className="sp-btn"
                          onClick={() => {
                            setActiveNotebookId(selectedNotebook.id);
                            toast('Active notebook set to "' + selectedNotebook.title + '".');
                          }}
                        >
                          Set active
                        </button>
                      )}
                      {!selectedNotebook.isDefault && (
                        <button
                          type="button"
                          className="sp-btn"
                          disabled={togglingId === selectedNotebook.id}
                          onClick={() => void toggleArchive(selectedNotebook)}
                        >
                          {togglingId === selectedNotebook.id
                            ? 'Updating…'
                            : selectedNotebook.archivedAt
                              ? 'Restore'
                              : 'Archive'}
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="nb-covers-grid" data-nb-grid="">
              {visible.map(nb => {
                const isActive = nb.id === activeNotebookId;
                const isArchived = Boolean(nb.archivedAt);
                const cloth = bookClothFor(nb);
                return (
                  <article
                    key={nb.id}
                    className={`nb-cover-card${isActive ? ' is-active' : ''}${isArchived ? ' is-archived' : ''}`}
                    data-notebook-card={nb.id}
                  >
                    <FollowCursorLabelTarget label="Open">
                      <button
                        type="button"
                        className="nb-cover-visual"
                        style={{ backgroundColor: cloth.bg, color: cloth.text }}
                        aria-label={`Open ${nb.title}`}
                        onClick={() => openNotebook(nb)}
                      >
                        <span className="nb-cover-spine" aria-hidden="true" />
                        <span className="nb-cover-kicker">
                          {nb.subject || (nb.isDefault ? 'Default notebook' : 'Notebook')}
                        </span>
                        <strong className="nb-cover-title">{nb.title}</strong>
                        <span className="nb-cover-foot">
                          {nb.sources} source{nb.sources === 1 ? '' : 's'} · {nb.chats} chat{nb.chats === 1 ? '' : 's'}
                        </span>
                      </button>
                    </FollowCursorLabelTarget>

                    <div className="nb-cover-footer">
                      <div className="nb-cover-meta">
                        <span className="artifact-row-date">{formatShortDate(nb.updatedAt)}</span>
                        <div className="nb-badges">
                          {isActive && !isArchived && (
                            <Badge variant="outline" className="nb-badge nb-badge-good">
                              Active
                            </Badge>
                          )}
                          {isArchived && (
                            <Badge variant="outline" className="nb-badge nb-badge-warn">
                              Archived
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="nb-card-actions">
                        <button
                          type="button"
                          className="sp-btn sp-btn-primary"
                          onClick={() => openNotebook(nb)}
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
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <ul className="nb-compact-list" data-nb-list="">
              {visible.map(nb => {
                const isActive = nb.id === activeNotebookId;
                const isArchived = Boolean(nb.archivedAt);
                const cloth = bookClothFor(nb);
                return (
                  <li
                    key={nb.id}
                    className={`nb-compact-row${isActive ? ' is-active' : ''}${isArchived ? ' is-archived' : ''}`}
                    data-notebook-card={nb.id}
                  >
                    <button
                      type="button"
                      className="nb-compact-main"
                      onClick={() => openNotebook(nb)}
                    >
                      <span
                        className="nb-compact-dot"
                        style={{ backgroundColor: cloth.bg }}
                        aria-hidden="true"
                      />
                      <span className="nb-compact-text">
                        <strong>{nb.title}</strong>
                        <small>
                          {nb.subject ? `${nb.subject} · ` : ''}
                          {nb.chats} chat{nb.chats === 1 ? '' : 's'} · {nb.sources} source
                          {nb.sources === 1 ? '' : 's'} · {formatShortDate(nb.updatedAt)}
                        </small>
                      </span>
                    </button>
                    <div className="nb-compact-actions">
                      {isActive && !isArchived && (
                        <span className="nb-active-chip">
                          <Check size={12} aria-hidden="true" /> Active
                        </span>
                      )}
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
                      <button
                        type="button"
                        className="sp-btn sp-btn-primary"
                        onClick={() => openNotebook(nb)}
                      >
                        Open
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </FollowCursorLabel>
    </ToolPage>
  );
}
