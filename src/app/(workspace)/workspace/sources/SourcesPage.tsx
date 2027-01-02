'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import dynamic from 'next/dynamic';
import { Icon } from '../../_components/Icon';
import type { Layout } from '../../_components/WorkspaceProvider';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';
import VirtualList from '../../_components/VirtualList';
import { useTasks } from '../planner/useTasks';
import { SourceFileIcon, SourceMeta, SourceTaskLine } from './SourceReader';
import UploadQueue, { type UploadPicker } from './UploadQueue';
import { Tabs, TabsList, TabsTrigger } from '../chat/_beui/components/motion/tabs';
import { AnimatedNumber } from '../chat/_orbui/components/animated-number';
import { StatusPill } from '../chat/_orbui/components/status-pill';
import { ThinkingSphere } from '../chat/_orbui/components/thinking-sphere';
import '../chat/orbui.css';
import { Tabs as WorkspaceTabs, TabsList as WorkspaceTabsList, TabsTrigger as WorkspaceTabsTrigger, TabsContent } from '../../_components/ui-kit/components/motion/tabs';
import { MotionConfig } from 'motion/react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import './sources.css';
import './source-workspace.css';

const SourceReader = dynamic(() => import('./SourceReader'), { ssr: false });
const LibraryWorkspace = dynamic(() => import('./LibraryWorkspace'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Source Library & PDF Reader…" />,
});
import { confirmSourceRemoval, sourceActions, sourceBytes, sourceDate, sourcePath, sourceQuota, sourceRemoval, sourceSnippet, sourcesByTask, sourceTopic, sourceTypes, taskSources, taskStatuses, visibleSources, type Source, type SourceAction, type SourceFilter, type SourcePreview, type SourceSort, type SourceStudy } from './source-data';

export type SourcesPageProps = {
  ready: boolean;
  layout: Layout;
  toast: (message: string) => void;
  onStudy: (action: SourceAction, source: SourceStudy) => void | boolean | Promise<void | boolean>;
  query?: string;
};

const view = { type: 'all' as SourceFilter, taskId: 'all', query: '', sort: 'newest' as SourceSort, grouped: false, attachTo: '' };

type ClipPayload = { title: string; url: string; text: string };

export function SourceCard({ source, preview, selected, busy, onOpen, onSelect, onStudy, onDelete }: {
  source: Source;
  preview?: SourcePreview;
  selected: boolean;
  busy: boolean;
  onOpen: (event: MouseEvent<HTMLButtonElement>) => void;
  onSelect: (checked: boolean) => void;
  onStudy: (action: SourceAction) => void;
  onDelete: () => void;
}) {
  const snippet = sourceSnippet(preview?.text ?? '');
  return (
    <div className={`library-row source-card${selected ? ' selected' : ''}`} data-source-card={source.id}>
      <label className="source-select-wrap" title={selected ? 'Deselect source' : 'Select source'}>
        <input className="source-select" type="checkbox" aria-label={`Select ${source.originalName}`} checked={selected}
          onChange={event => onSelect(event.currentTarget.checked)} />
      </label>
      <button className="source" type="button" aria-label={`Open ${source.originalName}`} onClick={onOpen}>
        <SourceFileIcon source={source} />
        <span className="file-text">
          <b>{source.originalName}</b>
          <SourceMeta source={source} preview={preview} />
          <SourceTaskLine source={source} />
          {snippet && <span className="source-snippet">{snippet}</span>}
        </span>
        <Icon name="right" size={15} />
      </button>
      <div className="source-actions" role="group" aria-label={`Study actions for ${source.originalName}`}>
        {sourceActions.map(item => <button key={item.id} className="source-action" type="button"
          aria-label={`${item.id === 'ask' ? 'Ask about' : `${item.label} from`} ${source.originalName}`}
          disabled={busy} onClick={() => onStudy(item.id)}><Icon name={item.icon} size={15} /><span>{item.short}</span></button>)}
        <button className="icon-button source-delete" type="button" aria-label={`Remove ${source.originalName}`}
          title="Remove source" disabled={busy} onClick={onDelete}><Icon name="trash" size={16} /></button>
      </div>
    </div>
  );
}

export default function SourcesPage({ ready, toast, onStudy, query }: SourcesPageProps) {
  const { prefs, lite } = useWorkspace();
  const { tasks, quota, loading, error, busy, mutate, reload } = useTasks(ready);
  const [mode, setMode] = useState<'tasks' | 'library'>('library');
  const [clip, setClip] = useState<ClipPayload | null>(null);
  const [filters, setFilters] = useState(() => ({ ...view }));
  const [selection, setSelection] = useState(() => new Set<string>());
  const [previews, setPreviews] = useState<Record<string, SourcePreview>>({});
  const [reader, setReader] = useState<{ path: string; trigger: HTMLElement } | null>(null);
  const [creating, setCreating] = useState(false);
  const pending = useRef(false);
  const picker = useRef<UploadPicker>(null);
  const search = useRef<HTMLInputElement>(null);
  const focusSearch = useCallback(() => search.current, []);
  useEffect(() => {
    const value = query ?? new URLSearchParams(window.location.search).get('q');
    if (value === null) return;
    view.query = value;
    setFilters(current => ({ ...current, query: value }));
  }, [query]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawClip = params.get('clip');
    if (rawClip) {
      try {
        const parsed = JSON.parse(rawClip) as Partial<ClipPayload>;
        if (parsed && typeof parsed.text === 'string' && parsed.text.trim()) {
          setClip({
            title: typeof parsed.title === 'string' && parsed.title ? parsed.title.slice(0, 200) : 'Web clip',
            url: typeof parsed.url === 'string' ? parsed.url.slice(0, 2048) : '',
            text: parsed.text.slice(0, 20000),
          });
          setMode('library');
          return;
        }
      } catch { /* ignore malformed clip payload */ }
    }
  }, []);
  const consumeClip = useCallback(() => {
    setClip(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('clip');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    } catch { /* ignore */ }
  }, []);
  const sources = useMemo(() => taskSources(tasks), [tasks]);
  const uploadTask = tasks.find(task => task.id === filters.attachTo);
  const filterTask = tasks.find(task => task.id === filters.taskId);
  const visible = visibleSources(sources, { ...filters, taskId: filterTask?.id ?? 'all' });
  const selected = sources.filter(source => selection.has(sourcePath(source)));
  const total = sources.length;
  const storage = sourceQuota(sources, quota);
  const groups = filters.grouped ? sourcesByTask(visible) : null;

  const setView = (patch: Partial<typeof view>) => {
    Object.assign(view, patch);
    setFilters(current => ({ ...current, ...patch }));
  };
  const clearFilters = () => setView({ type: 'all', query: '', taskId: 'all' });
  const chips = [
    filters.query.trim() && `Search: ${filters.query.trim()}`,
    filters.type !== 'all' && `Type: ${sourceTypes[filters.type]}`,
    filterTask && `Task: ${filterTask.title}`
  ].filter((value): value is string => typeof value === 'string' && Boolean(value));
  const cachePreview = useCallback((path: string, preview: SourcePreview) => {
    setPreviews(current => ({ ...current, [path]: preview }));
  }, []);

  const remove = async (items: Source[]) => {
    const failure = await mutate(items.map(sourceRemoval));
    if (!failure) setSelection(current => {
      const next = new Set(current);
      for (const source of items) next.delete(sourcePath(source));
      return next;
    });
  };

  const study = async (action: SourceAction, source: Source) => {
    if (pending.current || busy) return;
    const topic = sourceTopic(source);
    if ((action === 'quiz' || action === 'cards') && !topic) return;
    pending.current = true;
    setCreating(true);
    try {
      const success = await onStudy(action, { name: source.originalName, mimeType: source.mimeType, path: sourcePath(source), topic });
      if (success !== false) setReader(null);
    } catch { toast('Could not open this source.'); }
    finally { pending.current = false; setCreating(false); }
  };

  const renderCard = (source: Source) => {
    const path = sourcePath(source);
    return <SourceCard key={path} source={source} preview={previews[path]} selected={selection.has(path)}
      busy={busy || creating} onOpen={event => setReader({ path, trigger: event.currentTarget })}
      onSelect={checked => setSelection(current => {
        const next = new Set(current);
        if (checked) next.add(path);
        else next.delete(path);
        return next;
      })}
      onStudy={action => void study(action, source)}
      onDelete={() => { if (window.confirm(confirmSourceRemoval([source]))) void remove([source]); }} />;
  };

  return (
    <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
    <section className="source-workspace sources-amoled pagelm-ui" aria-labelledby="sourceHeading" data-react-sources="">
      <h1 id="sourceHeading">Sources</h1>
      <WorkspaceTabs value={mode} onValueChange={setMode} variant="underline">
        <WorkspaceTabsList aria-label="Sources view">
          <WorkspaceTabsTrigger value="library">Library</WorkspaceTabsTrigger>
          <WorkspaceTabsTrigger value="tasks">Task shelf</WorkspaceTabsTrigger>
        </WorkspaceTabsList>
        <TabsContent value="library">{mode === 'library' && <LibraryWorkspace toast={toast} clip={clip} onClipConsumed={consumeClip} />}</TabsContent>
        <TabsContent value="tasks">{mode === 'tasks' && (
        <div className="sources-shell">
          <details className="source-intake source-disclosure">
            <summary><Icon name="plus" size={16} /> Attach files to a task</summary>
            <p className="source-footnote">PDF, DOCX, TXT or Markdown · up to 1 MB each</p>
            <label className="live-source-task"><span>Attach to planner task</span>
              <select id="sourceTask" disabled={busy} value={uploadTask?.id ?? ''} onChange={event => setView({ attachTo: event.currentTarget.value })}>
                <option value="">Choose a task</option>
                {tasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
              </select>
            </label>
            {error && <p role="alert">{error}</p>}
            <UploadQueue ref={picker} taskId={uploadTask?.id ?? ''} taskName={uploadTask?.title} disabled={busy} toast={toast} reload={reload} />
          </details>
          <div className="sources-toolbar">
            <label className="search-field source-search"><Icon name="search" size={18} />
              <input ref={search} type="search" id="librarySearch" aria-label="Search your materials" placeholder="Search your materials"
                value={filters.query} onChange={event => setView({ query: event.currentTarget.value })} />
            </label>
            <div className="source-filters pagelm-beui" role="group" aria-label="Filter materials">
              <Tabs value={filters.type} onValueChange={type => setView({ type: type as SourceFilter })}>
                <TabsList aria-label="Filter materials" className="sources-tablist">
                  {(Object.keys(sourceTypes) as SourceFilter[]).map(type => (
                    <TabsTrigger key={type} value={type} className="sources-tab" indicatorClassName="sources-tab-indicator" labelClassName="sources-tab-label">{sourceTypes[type]}</TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>
          </div>
          <div className="sources-controls" aria-label="Source controls">
            <label className="source-control"><span>Sort</span><select id="sourceSort" value={filters.sort}
              onChange={event => setView({ sort: event.currentTarget.value as SourceSort })}>
              <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
              <option value="name">Name A–Z</option><option value="size">Largest first</option>
            </select></label>
            <label className="source-control"><span>Task</span><select id="sourceTaskFilter" value={filterTask?.id ?? 'all'}
              onChange={event => setView({ taskId: event.currentTarget.value })}>
              <option value="all">All tasks</option>{tasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
            </select></label>
            <label className="source-control"><span>Group</span><select id="sourceGroupBy" value={filters.grouped ? 'task' : 'none'}
              onChange={event => setView({ grouped: event.currentTarget.value === 'task' })}>
              <option value="none">No grouping</option><option value="task">By planner task</option>
            </select></label>
          </div>
          <div className="source-bulk-bar" aria-label="Bulk source actions">
            <span className="source-bulk-count" role="status">{selected.length ? `${selected.length} selected` : 'Select sources to remove several at once'}</span>
            <div className="source-bulk-actions">
              <button className="source-filter" type="button" disabled={!visible.length || busy}
                onClick={() => setSelection(current => new Set([...current, ...visible.map(sourcePath)]))}>Select all shown</button>
              {selected.length > 0 && <>
                <button className="source-filter" type="button" disabled={busy} onClick={() => setSelection(new Set())}>Clear selection</button>
                <button className="source-filter source-bulk-delete" type="button" disabled={busy}
                  onClick={() => { if (window.confirm(confirmSourceRemoval(selected, true))) void remove(selected); }}>
                  <Icon name="trash" size={14} /> Delete selected
                </button>
              </>}
            </div>
          </div>
          <div className="source-summary" id="sourceSummary">
            <div className="source-summary-row"><span className="source-count" role="status">{visible.length} of {total} material{total === 1 ? '' : 's'} shown</span>
              {chips.length > 0 && <><span className="source-chips">{chips.map(chip => <span className="source-chip" key={chip}>{chip}</span>)}</span>
                <button className="source-clear" type="button" onClick={clearFilters}>Clear filters</button></>}
            </div>
          </div>
          <div className="list source-list" id="libraryList">
            {loading ? <div className="pagelm-orbui source-loading" role="status"><StatusPill size="sm" icon={<ThinkingSphere size={24} />} label="Loading sources" active /></div> : !total && error
              ? <button className="action secondary" type="button" onClick={() => void reload()}>Try again</button>
              : !visible.length ? <div className="source-empty pagelm-orbui">
                <span className="source-empty-mark"><Icon name={total ? 'search' : 'folder'} size={23} /></span>
                <strong>{total ? 'No matching materials' : 'Your source shelf is empty'}</strong>
                <p>{total ? 'Try a different search or clear the filter.' : 'Attach a PDF, DOCX, TXT or Markdown file to a planner task, then turn it into quizzes, flashcards or SmartNotes.'}</p>
                {chips.length > 0 && <button className="action secondary" type="button" onClick={clearFilters}>Clear filters</button>}
              </div> : groups ? [...groups.entries()].map(([id, items]) => {
                const task = items[0].task;
                const due = sourceDate(task.dueAt, true);
                const bits = [`${items.length} material${items.length === 1 ? '' : 's'}`, taskStatuses[task.status], due && `Due ${due}`].filter(Boolean);
                return <section className="source-group" aria-label={task.title} key={id}>
                  <div className="source-group-head"><strong>{task.title}</strong><span>{bits.join(' · ')}</span></div>{items.map(renderCard)}
                </section>;
              }) : (
                <VirtualList
                  items={visible}
                  getKey={(item) => sourcePath(item)}
                  estimateSize={118}
                  threshold={20}
                  renderItem={(item) => renderCard(item)}
                />
              )}
          </div>
          {quota && <p className="source-footnote">{sourceBytes(storage.used)} of {sourceBytes(storage.limit)} used · {sourceBytes(storage.remaining)} remaining</p>}
        </div>
        )}</TabsContent>
      </WorkspaceTabs>
      {reader && <SourceReader key={reader.path} source={sources.find(source => sourcePath(source) === reader.path)} trigger={reader.trigger}
        fallback={focusSearch} preview={previews[reader.path]} cachePreview={cachePreview} busy={busy || creating}
        onClose={() => setReader(null)} onStudy={(action, source) => void study(action, source)} toast={toast} />}
    </section>
    </MotionConfig>
  );
}
