'use client';

import {
  useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent,
} from 'react';
import {
  ArrowUpRight, BookOpen, Check, Clock3, FileText, Plus, Search, Upload, X,
} from 'lucide-react';
import { emberColors, useWorkspace } from '../_components/WorkspaceProvider';
import { apiRequest, formatBytes, formatShortDate, type LibrarySource } from '../_components/workspace-api';
import { coverFor } from './art';
import Plate from './Plate';
import './library.css';
import { EmptyState } from '@/components/pagelm/empty-state';
import { PageFrame, PageHeader, StatChip, Badge } from '@/components/pagelm/page-kit';

function PageHead({ title, note, children }: { title: string; note?: string; children?: React.ReactNode }) {
  return (
    <header className="lm-lib__head">
      <div>
        <h1 className="lm-lib__title">{title}</h1>
        {note && <p className="lm-lib__note">{note}</p>}
      </div>
      {children && <div className="lm-lib__actions">{children}</div>}
    </header>
  );
}

function SearchField({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <label className="lm-lib__search">
      <Search size={14} strokeWidth={1.6} aria-hidden="true" />
      <input value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder} spellCheck={false} />
      {value && <button type="button" aria-label="Clear search" onClick={() => onChange('')}><X size={13} strokeWidth={1.8} /></button>}
    </label>
  );
}

/* ── Notebooks ───────────────────────────────────────────────────────── */

export function NotebooksView() {
  const { notebooks, notebooksLoading, refreshNotebooks, activeNotebookId, setActiveNotebookId, navigate, toast, prefs, lite } = useWorkspace();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [saving, setSaving] = useState(false);
  const ember = emberColors[prefs.color];

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const active = notebooks.filter(item => !item.archivedAt);
    if (!needle) return active;
    return active.filter(item => `${item.title} ${item.subject}`.toLowerCase().includes(needle));
  }, [notebooks, query]);

  async function create(event: FormEvent) {
    event.preventDefault();
    const name = title.trim();
    if (!name || saving) return;
    setSaving(true);
    try {
      const data = await apiRequest<{ ok: true; notebook: { id: string } }>('/api/v1/notebooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: name.slice(0, 120), subject: subject.trim().slice(0, 120) }),
      });
      await refreshNotebooks();
      if (data?.notebook?.id) setActiveNotebookId(data.notebook.id);
      setTitle('');
      setSubject('');
      setCreating(false);
      toast('Notebook created.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not create the notebook.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="lm-lib" aria-label="Notebooks">
      <div className="lm-lib__inner">
        <PageHead
          title="Notebooks"
          note="A notebook gathers the sources and conversations for one subject."
        >
          <SearchField value={query} onChange={setQuery} placeholder="Search notebooks" />
          <button type="button" className="lm-lib__primary" onClick={() => setCreating(value => !value)} aria-expanded={creating}>
            {creating ? <X size={14} strokeWidth={1.8} /> : <Plus size={14} strokeWidth={1.8} />}
            {creating ? 'Cancel' : 'New notebook'}
          </button>
        </PageHead>

        {creating && (
          <form className="lm-lib__create" onSubmit={create}>
            <input
              autoFocus
              value={title}
              maxLength={120}
              onChange={event => setTitle(event.target.value)}
              placeholder="Notebook title, e.g. Organic Chemistry"
              aria-label="Notebook title"
            />
            <input
              value={subject}
              maxLength={120}
              onChange={event => setSubject(event.target.value)}
              placeholder="Subject (optional)"
              aria-label="Notebook subject"
            />
            <button type="submit" className="lm-lib__primary" disabled={!title.trim() || saving}>
              {saving ? 'Creating…' : 'Create notebook'}
            </button>
          </form>
        )}

        {notebooksLoading && notebooks.length === 0 && <p className="lm-lib__status">Opening your notebooks…</p>}

        {!notebooksLoading && visible.length === 0 && (
          <div className="lm-lib__empty">
            <BookOpen size={22} strokeWidth={1.4} aria-hidden="true" />
            <p>{query ? `No notebook matches “${query}”.` : 'No notebooks yet. Create one to keep sources and sessions together.'}</p>
            {!query && <button type="button" className="lm-lib__primary" onClick={() => setCreating(true)}><Plus size={14} strokeWidth={1.8} /> New notebook</button>}
          </div>
        )}

        <div className="lm-books">
          {visible.map((notebook, index) => (
            <article
              className={`lm-book${notebook.id === activeNotebookId ? ' is-active' : ''}`}
              key={notebook.id}
              style={{ animationDelay: `${Math.min(index, 10) * 36}ms` }}
            >
              <button
                type="button"
                className="lm-book__cover"
                onClick={() => navigate(`notebooks/${encodeURIComponent(notebook.id)}`)}
                aria-label={`Open ${notebook.title}`}
              >
                <Plate plate={coverFor(notebook.id)} finish={prefs.material} accent={ember} intensity={Math.max(52, prefs.intensity)} thumb motion={false} lite={lite} />
                <span className="lm-book__spine" aria-hidden="true" />
                <span className="lm-book__label">
                  <small>{notebook.subject || 'Notebook'}</small>
                  <strong>{notebook.title}</strong>
                </span>
              </button>
              <div className="lm-book__meta">
                <span>{notebook.sources} source{notebook.sources === 1 ? '' : 's'} · {notebook.chats} session{notebook.chats === 1 ? '' : 's'}</span>
                {notebook.id === activeNotebookId ? (
                  <em className="lm-book__active"><Check size={11} strokeWidth={2.2} /> In use</em>
                ) : (
                  <button type="button" className="lm-book__use" onClick={() => { setActiveNotebookId(notebook.id); toast(`Now using ${notebook.title}.`); }}>
                    Use
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── Sources ─────────────────────────────────────────────────────────── */

function kindOf(source: LibrarySource) {
  const ext = source.filename.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf') return 'PDF';
  if (ext === 'docx') return 'DOC';
  if (ext === 'md' || ext === 'markdown') return 'MD';
  if (['mp3', 'wav', 'm4a', 'webm'].includes(ext)) return 'AUD';
  return ext ? ext.slice(0, 3).toUpperCase() : 'SRC';
}

export function SourcesView() {
  const { ready, navigate, toast, activeNotebookId, refreshNotebooks } = useWorkspace();
  const [sources, setSources] = useState<LibrarySource[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<{ ok: true; items: LibrarySource[] }>('/api/v1/sources?limit=100');
      setSources(Array.isArray(data.items) ? data.items.filter(item => item.state !== 'deleted') : []);
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => { if (ready) void load(); }, [ready, load]);

  const upload = useCallback(async (files: File[]) => {
    if (!files.length || uploading) return;
    setUploading(true);
    let uploaded = 0;
    try {
      for (const file of files.slice(0, 4)) {
        if (file.size > 1048576) throw new Error(`“${file.name}” is larger than 1 MB.`);
        const form = new FormData();
        form.append('file', file);
        if (activeNotebookId) form.append('notebookId', activeNotebookId);
        await apiRequest('/api/v1/sources', { method: 'POST', body: form });
        uploaded++;
      }
      toast(uploaded === 1 ? 'Source uploaded.' : `${uploaded} sources uploaded.`);
      await load();
      void refreshNotebooks();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Upload failed.');
      if (uploaded) await load();
    } finally {
      setUploading(false);
    }
  }, [activeNotebookId, load, refreshNotebooks, toast, uploading]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return sources;
    return sources.filter(item => item.filename.toLowerCase().includes(needle));
  }, [query, sources]);

  return (
    <section
      className={`lm-lib${dragging ? ' is-dragging' : ''}`}
      aria-label="Sources"
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(true); } }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={event => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragging(false);
        void upload(Array.from(event.dataTransfer.files));
      }}
    >
      <div className="lm-lib__inner">
        <PageHead
          title="Sources"
          note="Documents PageLM can search and cite. PDF, DOCX, TXT and Markdown, up to 1 MB each."
        >
          <SearchField value={query} onChange={setQuery} placeholder="Search sources" />
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept=".pdf,.docx,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
            onChange={event => { if (event.target.files) void upload(Array.from(event.target.files)); event.target.value = ''; }}
          />
          <button type="button" className="lm-lib__primary" disabled={uploading} onClick={() => picker.current?.click()}>
            <Upload size={14} strokeWidth={1.8} /> {uploading ? 'Uploading…' : 'Add source'}
          </button>
        </PageHead>

        {state === 'loading' && <p className="lm-lib__status">Reading the library…</p>}
        {state === 'error' && (
          <div className="lm-lib__empty">
            <p>The sources library could not be loaded.</p>
            <button type="button" className="lm-lib__primary" onClick={() => { setState('loading'); void load(); }}>Try again</button>
          </div>
        )}

        {state === 'ready' && visible.length === 0 && (
          <div className="lm-lib__empty">
            <FileText size={22} strokeWidth={1.4} aria-hidden="true" />
            <p>{query ? `No source matches “${query}”.` : 'No sources yet. Add a PDF or drop files here — PageLM cites the page it answers from.'}</p>
            {!query && <button type="button" className="lm-lib__primary" onClick={() => picker.current?.click()}><Upload size={14} strokeWidth={1.8} /> Add a source</button>}
          </div>
        )}

        <ul className="lm-srclist">
          {visible.map((source, index) => (
            <li key={source.id} style={{ animationDelay: `${Math.min(index, 12) * 24}ms` }}>
              <button type="button" className="lm-srcrow" onClick={() => navigate(`library/${encodeURIComponent(source.id)}`)}>
                <span className="lm-srcrow__kind" aria-hidden="true">{kindOf(source)}</span>
                <span className="lm-srcrow__name">{source.filename}</span>
                <span className="lm-srcrow__meta">
                  {source.pageCount ? `${source.pageCount} pages` : 'Document'}
                  {typeof source.bytes === 'number' ? ` · ${formatBytes(source.bytes)}` : ''}
                  {source.createdAt ? ` · ${formatShortDate(source.createdAt)}` : ''}
                </span>
                <span className={`lm-srcrow__state lm-srcrow__state--${source.state}`}>{source.state}</span>
                <ArrowUpRight size={15} strokeWidth={1.6} aria-hidden="true" className="lm-srcrow__go" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ── Sessions ────────────────────────────────────────────────────────── */

export function SessionsView() {
  const { chat, navigate, notebooks, toast } = useWorkspace();
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const [query, setQuery] = useState('');
  const [deleting, setDeleting] = useState<string[]>([]);

  async function removeSession(id: string, title: string) {
    if (chat.read(id).pending || deleting.includes(id)) return;
    if (!window.confirm(`Delete “${title}” and its messages, uploaded text and unsent draft?`)) return;
    setDeleting(current => [...current, id]);
    try {
      const response = await fetch(`/chats/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!response.ok) {
        throw new Error(response.status === 409 ? 'Wait for this answer to finish before deleting the session.'
          : 'Could not delete the session.');
      }
      chat.forget(id);
      void chat.refresh().catch(() => {});
      toast('Session deleted.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not delete the session.');
    } finally {
      setDeleting(current => current.filter(item => item !== id));
    }
  }

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = [...summaries].sort((a, b) => b.at - a.at);
    if (!needle) return list;
    return list.filter(item => (item.title || '').toLowerCase().includes(needle));
  }, [query, summaries]);

  const groups = useMemo(() => {
    const now = Date.now();
    const day = 86_400_000;
    const buckets: { label: string; items: typeof visible }[] = [
      { label: 'Today', items: [] },
      { label: 'This week', items: [] },
      { label: 'Earlier', items: [] },
    ];
    for (const item of visible) {
      const age = now - item.at;
      if (age < day) buckets[0].items.push(item);
      else if (age < day * 7) buckets[1].items.push(item);
      else buckets[2].items.push(item);
    }
    return buckets.filter(bucket => bucket.items.length > 0);
  }, [visible]);

  return (
    <PageFrame accent="sky" className="lm-sess-page">
      <PageHeader
        kicker="Workspace · Sessions"
        title="Sessions"
        lede="Every conversation you've started, newest first. Pick one up where you left off."
        actions={<SearchField value={query} onChange={setQuery} placeholder="Search sessions" />}
      >
        <div className="lm-sess-stats">
          <StatChip label="conversations" value={summaries.length} accent="sky" />
          <StatChip label="shown" value={visible.length} accent="violet" />
        </div>
      </PageHeader>

      {visible.length === 0 && (
        <EmptyState
          icon={<Clock3 size={18} strokeWidth={1.5} aria-hidden="true" />}
          title={query ? `No session matches “${query}”` : 'No sessions yet'}
          description={query
            ? 'Try a different title, or clear the search to see every conversation.'
            : 'Ask your first question from Home and it will appear here.'}
        />
      )}

      {groups.map(group => (
        <section className="lm-sessgroup" key={group.label} aria-label={group.label}>
          <div className="lm-sessgroup__head">
            <span className="lm-sessgroup__rule" aria-hidden="true" />
            <h2>{group.label}</h2>
            <Badge accent="sky">{group.items.length}</Badge>
          </div>
          <ul>
            {group.items.map(item => {
              const notebook = item.notebookId ? notebooks.find(entry => entry.id === item.notebookId) : undefined;
              return (
                <li key={item.id} className="lm-sessrow-wrap">
                  <button type="button" className="lm-sessrow" onClick={() => navigate(`learn/${encodeURIComponent(item.id)}`)}>
                    <span className="lm-sessrow__mark" aria-hidden="true"><Clock3 size={15} strokeWidth={1.6} /></span>
                    <span className="lm-sessrow__copy">
                      <span className="lm-sessrow__title">{item.title || 'Untitled session'}</span>
                      {notebook && <span className="lm-sessrow__nb">{notebook.title}</span>}
                    </span>
                    <span className="lm-sessrow__when">
                      {new Date(item.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                    <ArrowUpRight size={15} strokeWidth={1.6} aria-hidden="true" className="lm-sessrow__go" />
                  </button>
                  <button
                    type="button"
                    className="lm-sessrow__del"
                    aria-label={`Delete ${item.title || 'session'}`}
                    title="Delete session"
                    disabled={deleting.includes(item.id)}
                    onClick={() => void removeSession(item.id, item.title || 'Untitled session')}
                  >
                    <X size={14} strokeWidth={1.6} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </PageFrame>
  );
}
